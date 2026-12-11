import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { TaskStore } from "../src/store.js";
import { EventBus } from "../src/events.js";
import { TaskExecutor } from "../src/executor.js";
import { FakeOpenCodeClient, OpenCodeClient } from "../src/opencode-client.js";
import { FileService } from "../src/files.js";
import { AuditLog } from "../src/audit.js";
import { loadConfig, PROJECT_ROOT } from "../src/config.js";
import { ScreenshotService } from "../src/screenshot.js";
import { validateScreenshotArgs } from "../src/validate.js";
import { makeTmpDir, makeServer, api, waitFor, TOKENS } from "../test-support/helpers.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeExec(t, client, opts = {}) {
  const store = new TaskStore(null);
  const events = new EventBus();
  const executor = new TaskExecutor({ store, events, client, retryBaseMs: 5, defaultTimeoutMs: 60000, ...opts });
  executor.start();
  t.after(() => executor.stop());
  return { store, events, executor, client };
}

// ---------------- store ----------------

test("store: idempotency key reused with a different payload is a 409 conflict, same payload dedups", () => {
  const store = new TaskStore(null);
  const first = store.create({
    title: "A",
    instruction: "go",
    idempotencyKey: "k1",
    model: { id: "m1", providerID: "p1" },
  });
  // Same payload, different key order in the model object: still a replay.
  const replay = store.create({
    title: "A",
    instruction: "go",
    idempotencyKey: "k1",
    model: { providerID: "p1", id: "m1" },
  });
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.task.id, first.task.id);
  // Same key, different instruction: refuse instead of returning an
  // unrelated task as if it were the requested one.
  assert.throws(
    () => store.create({ title: "A", instruction: "DIFFERENT", idempotencyKey: "k1", model: { id: "m1", providerID: "p1" } }),
    (e) => e.code === "idempotency_conflict" && e.status === 409
  );
  assert.equal(store.list({}).total, 1);
});

test("store: debounced persist failure does not crash; next flush after recovery persists", async (t) => {
  const tmp = await makeTmpDir(t);
  const blocker = path.join(tmp, "blocker");
  fs.writeFileSync(blocker, "not a directory", "utf8");
  const file = path.join(blocker, "tasks.json");
  const store = new TaskStore(file);
  const { task } = store.create({ title: "Durable-ish", instruction: "go" });
  // The 25ms debounced flush will fail (parent path is a file). Pre-fix this
  // threw out of the timer and crashed the process.
  await sleep(200);
  assert.equal(store.get(task.id).status, "queued");
  assert.throws(() => store.flush(), /ENOTDIR|EEXIST|EPERM|ENOENT/i);
  // Remove the obstruction: the next flush must succeed completely.
  fs.unlinkSync(blocker);
  store.flush();
  const onDisk = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(onDisk.tasks.length, 1);
  assert.equal(onDisk.tasks[0].id, task.id);
  assert.ok(!fs.readdirSync(path.dirname(file)).some((f) => f.includes(".tmp-")), "no tmp leftovers");
  store.remove(task.id);
  store.flush();
});

test("store: wrong-shape file is backed up; malformed entries are normalized, not fatal", async (t) => {
  const tmp = await makeTmpDir(t);
  const file = path.join(tmp, "tasks.json");
  fs.writeFileSync(file, JSON.stringify({ tasks: "nope" }), "utf8");
  const store = new TaskStore(file);
  assert.equal(store.list({}).total, 0);
  assert.ok(fs.readdirSync(tmp).some((f) => f.startsWith("tasks.json.corrupt-")));

  const file2 = path.join(tmp, "tasks2.json");
  fs.writeFileSync(
    file2,
    JSON.stringify({
      version: 1,
      tasks: [
        { id: 123 },
        {
          id: "tsk_ok",
          title: 42,
          instruction: "go",
          status: "weird",
          attempts: "three",
          prompts: "not-an-array",
          history: null,
          nextAttemptAt: "junk",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "tsk_q",
          title: "Queued",
          instruction: "run me",
          status: "queued",
          nextAttemptAt: "also-junk",
          createdAt: "2026-01-02T00:00:00.000Z",
        },
      ],
    }),
    "utf8"
  );
  const store2 = new TaskStore(file2);
  assert.equal(store2.list({}).total, 2, "entry without a string id is skipped");
  const bad = store2.get("tsk_ok");
  assert.equal(bad.status, "failed", "unknown persisted status becomes terminal, never re-executed blindly");
  assert.equal(bad.attempts, 0);
  assert.equal(bad.maxAttempts, 3);
  assert.deepEqual(bad.prompts, [{ kind: "initial", text: "go", at: "2026-01-01T00:00:00.000Z" }], "prompts rebuilt from instruction");
  assert.equal(bad.error.code, "store_corrupt");
  store2.recoverInterrupted();
  assert.equal(store2.get("tsk_q").nextAttemptAt, null, "unparseable retry time cleared so the task is not stranded");
});

// ---------------- executor ----------------

test("executor: manual retry gets a fresh attempts budget", async (t) => {
  const client = new FakeOpenCodeClient();
  const { store, executor } = await makeExec(t, client);
  client.failNextPrompts = 99;
  const { task } = store.create({ title: "Budget", instruction: "try hard", maxAttempts: 2 });
  executor.enqueue(task.id);
  assert.equal((await executor.whenSettled(task.id, 5000)).status, "failed");
  assert.equal(store.get(task.id).attempts, 2);
  // One more transient failure after the manual retry, then success. With
  // the old (non-reset) budget this single failure was terminal.
  client.failNextPrompts = 1;
  executor.retry(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "succeeded");
  assert.equal(done.attempts, 2);
});

test("executor: empty assistant reply is a failure, tools-only reply is a success", async (t) => {
  class EmptyClient extends FakeOpenCodeClient {
    async prompt(sessionID, text) {
      const entry = this._require(sessionID);
      entry.messages.push({ id: "msg_u", type: "user", text, time: { created: Date.now() } });
      entry.messages.push({ id: "msg_a", type: "assistant", content: [], finish: "stop", time: { created: Date.now() } });
      entry.busy = false;
      return { id: "msg_u" };
    }
  }
  const a = await makeExec(t, new EmptyClient());
  const { task: emptyTask } = a.store.create({ title: "Empty", instruction: "say something", maxAttempts: 1 });
  a.executor.enqueue(emptyTask.id);
  const emptyDone = await a.executor.whenSettled(emptyTask.id, 5000);
  assert.equal(emptyDone.status, "failed");
  assert.equal(emptyDone.error.code, "opencode_error");
  assert.equal(emptyDone.error.status, 502);
  assert.match(emptyDone.error.message, /empty assistant reply/);

  class ToolsOnlyClient extends FakeOpenCodeClient {
    async prompt(sessionID, text) {
      const entry = this._require(sessionID);
      entry.messages.push({ id: "msg_u", type: "user", text, time: { created: Date.now() } });
      entry.messages.push({
        id: "msg_a",
        type: "assistant",
        content: [{ type: "tool", id: "tool_1", name: "fake.echo", executed: true, state: { type: "completed" } }],
        finish: "stop",
        time: { created: Date.now() },
      });
      entry.busy = false;
      return { id: "msg_u" };
    }
  }
  const b = await makeExec(t, new ToolsOnlyClient());
  const { task: toolsTask } = b.store.create({ title: "ToolsOnly", instruction: "do the thing", maxAttempts: 1 });
  b.executor.enqueue(toolsTask.id);
  const toolsDone = await b.executor.whenSettled(toolsTask.id, 5000);
  assert.equal(toolsDone.status, "succeeded");
  assert.equal(toolsDone.result.text, "");
  assert.equal(toolsDone.result.tools.length, 1);
});

test("executor: cancel while running stays cancelled and emits no succeeded/failed", async (t) => {
  class SlowClient extends FakeOpenCodeClient {
    async prompt(sessionID, text) {
      const entry = this._require(sessionID);
      entry.busy = true;
      entry.messages.push({ id: "msg_u", type: "user", text, time: { created: Date.now() } });
      setTimeout(() => {
        entry.messages.push({
          id: "msg_a",
          type: "assistant",
          content: [{ type: "text", text: "late reply" }],
          finish: "stop",
          time: { created: Date.now() },
        });
        entry.busy = false;
      }, 80);
      return { id: "msg_u" };
    }
  }
  const { store, events, executor } = await makeExec(t, new SlowClient());
  const { task } = store.create({ title: "Slow", instruction: "take your time" });
  executor.enqueue(task.id);
  await waitFor(() => store.get(task.id).status === "running");
  await executor.cancel(task.id);
  await sleep(200);
  assert.equal(store.get(task.id).status, "cancelled");
  const types = events.replay(0, task.id).map((e) => e.type);
  assert.ok(types.includes("task.cancelled"));
  assert.ok(!types.includes("task.succeeded"), "cancelled task must never emit succeeded");
  assert.ok(!types.includes("task.failed"), "cancelled task must never emit failed");
});

test("executor: timeout interrupts the still-running session and records a structured error", async (t) => {
  class HangClient extends FakeOpenCodeClient {
    async prompt(sessionID, text) {
      const entry = this._require(sessionID);
      entry.busy = true;
      entry.messages.push({ id: "msg_u", type: "user", text, time: { created: Date.now() } });
      return { id: "msg_u" }; // never finishes, never goes idle
    }
  }
  const client = new HangClient();
  let interrupts = 0;
  const origInterrupt = client.interrupt.bind(client);
  client.interrupt = async (sid) => {
    interrupts++;
    return origInterrupt(sid);
  };
  const { store, executor } = await makeExec(t, client);
  const { task } = store.create({ title: "Hang", instruction: "never finish", maxAttempts: 1, timeoutMs: 120 });
  executor.enqueue(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "failed");
  assert.equal(done.error.code, "task_timeout");
  assert.equal(done.error.status, 504);
  assert.ok(interrupts >= 1, "timed-out session must be interrupted before terminal failure");
});

test("executor: prompt is never sent after the deadline (slow anchor fetch)", async (t) => {
  class SlowAnchorClient extends FakeOpenCodeClient {
    async listMessages(sessionID, opts = {}) {
      if (opts.limit === 1 && opts.order === "desc") await sleep(90);
      return super.listMessages(sessionID, opts);
    }
  }
  const client = new SlowAnchorClient();
  let promptCalls = 0;
  const origPrompt = client.prompt.bind(client);
  client.prompt = async (...args) => {
    promptCalls++;
    return origPrompt(...args);
  };
  const { store, executor } = await makeExec(t, client);
  const { task } = store.create({ title: "Late", instruction: "do not send", maxAttempts: 1, timeoutMs: 40 });
  executor.enqueue(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "failed");
  assert.equal(done.error.code, "task_timeout");
  assert.equal(promptCalls, 0, "no work may be sent to OpenCode after the deadline");
});

test("executor: stale busy session is interrupted before re-prompting (recovery duplicate guard)", async (t) => {
  const client = new FakeOpenCodeClient();
  const order = [];
  const origInterrupt = client.interrupt.bind(client);
  client.interrupt = async (sid) => {
    order.push("interrupt");
    return origInterrupt(sid);
  };
  const origPrompt = client.prompt.bind(client);
  client.prompt = async (...args) => {
    order.push("prompt");
    return origPrompt(...args);
  };
  const { store, executor } = await makeExec(t, client);
  // Simulate crash recovery: session already exists and OpenCode still
  // considers it busy executing the pre-crash prompt.
  const session = await client.createSession({ title: "stale" });
  client.sessions.get(session.id).busy = true;
  const { task } = store.create({ title: "Recovered", instruction: "run once" });
  store.update(task.id, (x) => {
    x.sessionID = session.id;
  });
  executor.enqueue(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "succeeded");
  assert.deepEqual(order.slice(0, 2), ["interrupt", "prompt"]);
});

test("executor: gone or malformed session is recreated with a history note", async (t) => {
  const client = new FakeOpenCodeClient();
  const { store, executor } = await makeExec(t, client);
  const { task } = store.create({ title: "Sessions", instruction: "first" });
  executor.enqueue(task.id);
  const first = await executor.whenSettled(task.id, 5000);
  assert.equal(first.status, "succeeded");
  const firstSession = first.sessionID;

  client.sessions.delete(firstSession);
  executor.sendInstruction(task.id, "second");
  const second = await executor.whenSettled(task.id, 5000);
  assert.equal(second.status, "succeeded");
  assert.notEqual(second.sessionID, firstSession);
  assert.ok(second.history.some((h) => h.type === "task.session_recreated"));
  const secondSession = second.sessionID; // whenSettled returns the live task object

  // Malformed 200 from getSession (no id) must also recreate, not be
  // trusted as proof the session exists.
  client.getSession = async () => ({});
  executor.sendInstruction(task.id, "third");
  const third = await executor.whenSettled(task.id, 5000);
  assert.equal(third.status, "succeeded");
  assert.notEqual(third.sessionID, secondSession);
});

test("executor: maxConcurrent is honored and duplicate enqueues do not duplicate prompts", async (t) => {
  class TrackingClient extends FakeOpenCodeClient {
    constructor() {
      super();
      this.waiting = 0;
      this.maxWaiting = 0;
    }
    async waitForIdle(sessionID, timeoutMs) {
      this.waiting++;
      this.maxWaiting = Math.max(this.maxWaiting, this.waiting);
      try {
        return await super.waitForIdle(sessionID, timeoutMs);
      } finally {
        this.waiting--;
      }
    }
  }
  const client = new TrackingClient();
  const { store, executor } = await makeExec(t, client, { maxConcurrent: 1 });
  const ids = [];
  for (const name of ["one", "two", "three"]) {
    const { task } = store.create({ title: name, instruction: `job ${name}` });
    ids.push(task.id);
    executor.enqueue(task.id);
    executor.enqueue(task.id); // duplicate enqueue must be a no-op
    executor.enqueue(task.id);
  }
  const settled = await Promise.all(ids.map((id) => executor.whenSettled(id, 8000)));
  assert.ok(settled.every((x) => x.status === "succeeded"));
  assert.equal(client.maxWaiting, 1, "never more than maxConcurrent executions waited on");
  for (const done of settled) {
    const messages = await client.listMessages(done.sessionID);
    assert.equal(messages.filter((m) => m.type === "user").length, 1, "exactly one prompt per task");
  }
});

// ---------------- files ----------------

test("FileService: invalid UTF-8 without NUL is base64 (never silently corrupted text); listing reports truncation", async (t) => {
  const tmp = await makeTmpDir(t);
  const svc = new FileService({ fileRoots: [tmp], rootDir: tmp, maxFileBytes: 1024 });
  const badUtf8 = Buffer.from([0x61, 0xff, 0xfe, 0x62]);
  fs.writeFileSync(path.join(tmp, "latin1.txt"), badUtf8);
  const bad = svc.read("latin1.txt");
  assert.equal(bad.encoding, "base64");
  assert.equal(bad.content, badUtf8.toString("base64"));
  assert.equal(bad.size, 4);

  fs.writeFileSync(path.join(tmp, "utf8.txt"), "héllo wörld ✓", "utf8");
  const good = svc.read("utf8.txt");
  assert.equal(good.encoding, "utf8");
  assert.equal(good.content, "héllo wörld ✓");

  const many = path.join(tmp, "many");
  fs.mkdirSync(many);
  for (let i = 0; i < 505; i++) fs.writeFileSync(path.join(many, `f${String(i).padStart(3, "0")}.txt`), "");
  const listed = svc.list("many");
  assert.equal(listed.entries.length, 500);
  assert.equal(listed.truncated, true);
  assert.equal(svc.list(".").truncated, false);
});

// ---------------- audit ----------------

test("AuditLog: rotation bounds growth, read sees newest across generations, deep redaction", async (t) => {
  const tmp = await makeTmpDir(t);
  const file = path.join(tmp, "audit.jsonl");
  const log = new AuditLog(file, { maxBytes: 600 });
  let last;
  for (let i = 0; i < 40; i++) {
    last = log.record({
      actor: { role: "operator", keyId: "op:1" },
      action: "test.action",
      target: `t${i}`,
      detail: { n: i, nested: { apiKey: "supersecretvalue123", keep: "x".repeat(800), deep: { instruction: "do the thing" } } },
    });
  }
  assert.ok(fs.existsSync(`${file}.1`), "rotated generation exists");
  assert.ok(fs.statSync(file).size <= 600 + 1024, "current file stays bounded");
  assert.ok(fs.statSync(`${file}.1`).size <= 600 + 1024, "rotated file stays bounded");
  const read = log.read({ limit: 200 });
  assert.ok(read.length > 0 && read.length < 40, "only bounded generations are retained");
  const newest = read[0];
  assert.equal(newest.target, "t39");
  const serialized = JSON.stringify(read);
  assert.ok(!serialized.includes("supersecretvalue123"), "secret never reaches the log at any depth");
  assert.ok(!serialized.includes("do the thing"), "instruction text is fingerprinted, not stored");
  assert.equal(newest.detail.nested.deep.instruction.redacted, true);
  assert.equal(last.detail.nested.keep.length, 500, "long strings capped");
});

// ---------------- config ----------------

function configEnv(overrides = {}) {
  return {
    AJAX_ADMIN_TOKEN: "admin-token-distinct-1",
    AJAX_OPERATOR_TOKEN: "operator-token-distinct",
    AJAX_VIEWER_TOKEN: "viewer-token-distinct",
    ...overrides,
  };
}

test("config: duplicate token across roles and absurd numeric caps fail closed", () => {
  assert.throws(
    () => loadConfig({ env: configEnv({ AJAX_OPERATOR_TOKEN: "admin-token-distinct-1" }), rootDir: PROJECT_ROOT }),
    (e) => e.code === "config_error" && (e.details ?? []).join(" ").includes("duplicates")
  );
  assert.throws(
    () => loadConfig({ env: configEnv({ AJAX_MAX_CONCURRENT: "65" }), rootDir: PROJECT_ROOT }),
    (e) => e.code === "config_error" && (e.details ?? []).join(" ").includes("AJAX_MAX_CONCURRENT must be at most 64")
  );
  assert.throws(
    () => loadConfig({ env: configEnv({ AJAX_TASK_TIMEOUT_MS: "999999999" }), rootDir: PROJECT_ROOT }),
    (e) => e.code === "config_error" && (e.details ?? []).join(" ").includes("AJAX_TASK_TIMEOUT_MS")
  );
  const ok = loadConfig({ env: configEnv(), rootDir: PROJECT_ROOT });
  assert.equal(ok.tokens.length, 3);
});

// ---------------- screenshot integrity ----------------

test("ScreenshotService: truncated PNG/JPEG (valid header, missing trailer) is rejected", async (t) => {
  const FIXTURE_PNG_B64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
  const png = Buffer.from(FIXTURE_PNG_B64, "base64");
  const truncatedPng = png.subarray(0, 24).toString("base64"); // header only, no IEND
  const badPng = new ScreenshotService({
    captureFn: async () => ({ width: 1, height: 1, format: "png", image_base64: truncatedPng }),
  });
  await assert.rejects(
    () => badPng.capture(validateScreenshotArgs({ format: "png" })),
    (e) => e.code === "screenshot_invalid_response"
  );
  const badJpeg = new ScreenshotService({
    captureFn: async () => ({
      width: 2,
      height: 2,
      format: "jpeg",
      image_base64: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64"), // no FF D9 terminator
    }),
  });
  await assert.rejects(
    () => badJpeg.capture(validateScreenshotArgs({ format: "jpeg" })),
    (e) => e.code === "screenshot_invalid_response"
  );
  const goodJpeg = new ScreenshotService({
    captureFn: async () => ({
      width: 2,
      height: 2,
      format: "jpeg",
      image_base64: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]).toString("base64"),
    }),
  });
  const shot = await goodJpeg.capture(validateScreenshotArgs({ format: "jpeg" }));
  assert.equal(shot.mimeType, "image/jpeg");
});

// ---------------- OpenCode client contract ----------------

test("OpenCodeClient: malformed active-sessions payload normalizes to {}; prompt passes timeout signal", async () => {
  let captured = null;
  const client = new OpenCodeClient({
    baseUrl: "http://127.0.0.1:4096",
    fetchImpl: async (url, opts) => {
      captured = { url, opts };
      const body = url.includes("/api/session/active") ? { data: "busy-string" } : { data: { id: "msg1" } };
      return { ok: true, status: 200, text: async () => JSON.stringify(body) };
    },
  });
  assert.deepEqual(await client.activeSessions(), {});
  const prompted = await client.prompt("ses1", "hi", { timeoutMs: 1234 });
  assert.equal(prompted.id, "msg1");
  assert.ok(captured.opts.signal instanceof AbortSignal, "request is time-bounded");
});

// ---------------- server / MCP ----------------

test("server: malformed URL escape is a 400 (not 500); session create validates field types", async (t) => {
  const rt = await makeServer(t);
  const bad = await api(rt.baseUrl, "/api/tasks/%E0%A4%A", { token: TOKENS.viewer });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.error.code, "validation_error");

  const badWorkspace = await api(rt.baseUrl, "/api/sessions", { token: TOKENS.operator, method: "POST", body: { workspace: 123 } });
  assert.equal(badWorkspace.status, 400);
  const badModel = await api(rt.baseUrl, "/api/sessions", { token: TOKENS.operator, method: "POST", body: { model: { id: "x" } } });
  assert.equal(badModel.status, 400);
  const badAgent = await api(rt.baseUrl, "/api/sessions", { token: TOKENS.operator, method: "POST", body: { agent: 42 } });
  assert.equal(badAgent.status, 400);
});

test("server: idempotency-key payload mismatch is a 409 over REST; identical replay dedups", async (t) => {
  const rt = await makeServer(t);
  const body = { title: "Idem", instruction: "run it", workspace: rt.tmp, idempotencyKey: "rest-k1" };
  const first = await api(rt.baseUrl, "/api/tasks", { token: TOKENS.operator, method: "POST", body });
  assert.equal(first.status, 201);
  const mismatch = await api(rt.baseUrl, "/api/tasks", {
    token: TOKENS.operator,
    method: "POST",
    body: { ...body, instruction: "run something else" },
  });
  assert.equal(mismatch.status, 409);
  assert.equal(mismatch.json.error.code, "idempotency_conflict");
  const replay = await api(rt.baseUrl, "/api/tasks", { token: TOKENS.operator, method: "POST", body });
  assert.equal(replay.status, 200);
  assert.equal(replay.json.deduplicated, true);
  assert.equal(replay.json.task.id, first.json.task.id);
  await waitFor(async () => (await api(rt.baseUrl, `/api/tasks/${first.json.task.id}`, { token: TOKENS.viewer })).json.task.status === "succeeded");
});

async function mcpCall(baseUrl, token, name, args, id = 1) {
  const res = await api(baseUrl, "/mcp", {
    token,
    method: "POST",
    body: { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } },
  });
  return res.json?.result;
}

test("MCP: duplicate create adds no history spam; list_events reports truncation and gaps", async (t) => {
  const rt = await makeServer(t);
  const args = { title: "MCP idem", instruction: "hello mcp", workspace: rt.tmp, idempotencyKey: "mcp-k1" };
  const first = await mcpCall(rt.baseUrl, TOKENS.operator, "ajax_create_task", args);
  assert.equal(first.isError, false);
  const taskId = first.structuredContent.task.id;
  const createdCount = () => rt.store.get(taskId).history.filter((h) => h.type === "task.created").length;
  const before = createdCount();
  const second = await mcpCall(rt.baseUrl, TOKENS.operator, "ajax_create_task", args, 2);
  assert.equal(second.structuredContent.deduplicated, true);
  assert.equal(second.structuredContent.task.id, taskId);
  assert.equal(createdCount(), before, "duplicate submission must not append creation history");
  assert.ok(!rt.store.get(taskId).history.some((h) => h.type === "task.deduplicated"));

  // Flood the event bus beyond its capacity so early seqs are evicted.
  for (let i = 0; i < 1100; i++) rt.events.emit("task.running", { attempt: 1 }, taskId);
  const listed = await mcpCall(rt.baseUrl, TOKENS.viewer, "ajax_list_events", { taskId, afterSeq: 0, limit: 5 }, 3);
  assert.equal(listed.structuredContent.events.length, 5);
  assert.equal(listed.structuredContent.truncated, true);
  const gapped = await mcpCall(rt.baseUrl, TOKENS.viewer, "ajax_list_events", { taskId, afterSeq: 1, limit: 5 }, 4);
  assert.equal(gapped.structuredContent.gap, true, "evicted replay window is reported, not silently incomplete");
});
