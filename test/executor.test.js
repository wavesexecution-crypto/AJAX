import test from "node:test";
import assert from "node:assert/strict";
import { TaskStore } from "../src/store.js";
import { EventBus } from "../src/events.js";
import { TaskExecutor } from "../src/executor.js";
import { FakeOpenCodeClient, extractAssistantResult } from "../src/opencode-client.js";
import { makeTmpDir } from "../test-support/helpers.js";

async function makeExecutor(t) {
  const tmp = await makeTmpDir(t);
  const store = new TaskStore(null);
  const events = new EventBus();
  const client = new FakeOpenCodeClient();
  const executor = new TaskExecutor({ store, events, client, retryBaseMs: 5, defaultTimeoutMs: 60000 });
  executor.start();
  t.after(() => executor.stop());
  return { tmp, store, events, client, executor };
}

test("executor runs a task to success and captures result + tool summary", async (t) => {
  const { store, executor } = await makeExecutor(t);
  const { task } = store.create({ title: "Greet", instruction: "Say hello world" });
  executor.enqueue(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "succeeded");
  assert.match(done.result.text, /Fake OpenCode executed: Say hello world/);
  assert.deepEqual(done.result.tools, [{ name: "fake.echo", state: "completed" }]);
  assert.ok(done.sessionID, "session id recorded");
  assert.equal(done.attempts, 1);
});

test("follow-up instruction runs on the same session with fresh attempts", async (t) => {
  const { store, executor, client } = await makeExecutor(t);
  const { task } = store.create({ title: "Two steps", instruction: "Step one" });
  executor.enqueue(task.id);
  const first = await executor.whenSettled(task.id, 5000);
  const sessionId = first.sessionID;

  executor.sendInstruction(task.id, "Step two please");
  const second = await executor.whenSettled(task.id, 5000);
  assert.equal(second.status, "succeeded");
  assert.equal(second.sessionID, sessionId);
  assert.equal(second.attempts, 1);
  assert.match(second.result.text, /Step two please/);
  const messages = await client.listMessages(sessionId);
  assert.equal(messages.filter((m) => m.type === "user").length, 2);
});

test("transient prompt failure is retried and then succeeds", async (t) => {
  const { store, executor, client } = await makeExecutor(t);
  client.failNextPrompts = 1;
  const { task } = store.create({ title: "Flaky", instruction: "Retry me", maxAttempts: 3 });
  executor.enqueue(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "succeeded");
  assert.equal(done.attempts, 2);
});

test("persistent failure ends failed after maxAttempts with error recorded", async (t) => {
  const { store, executor, client, events } = await makeExecutor(t);
  client.failNextPrompts = 99;
  const { task } = store.create({ title: "Doomed", instruction: "Always fails", maxAttempts: 2 });
  executor.enqueue(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "failed");
  assert.equal(done.attempts, 2);
  assert.match(done.error.message, /injected/);
  const types = events.replay(0, task.id).map((e) => e.type);
  assert.ok(types.includes("task.retry_scheduled"));
  assert.ok(types.includes("task.failed"));
});

test("manual retry re-runs a failed task once the failure clears", async (t) => {
  const { store, executor, client } = await makeExecutor(t);
  client.failNextPrompts = 99;
  const { task } = store.create({ title: "Retry me later", instruction: "try again", maxAttempts: 1 });
  executor.enqueue(task.id);
  assert.equal((await executor.whenSettled(task.id, 5000)).status, "failed");
  client.failNextPrompts = 0;
  executor.retry(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "succeeded");
  assert.match(done.result.text, /try again/);
});

test("cancel of a queued task prevents execution", async (t) => {
  const { store, client } = await makeExecutor(t);
  const executor2 = new TaskExecutor({ store, events: new EventBus(), client, retryBaseMs: 5 });
  // Not started: task stays queued until cancelled.
  const { task } = store.create({ title: "Never runs", instruction: "noop" });
  await executor2.cancel(task.id);
  assert.equal(store.get(task.id).status, "cancelled");
  assert.equal(client.sessions.size, 0, "no OpenCode session should be created for a cancelled queued task");
});

test("executor captures the reply on sessions with more messages than one page (200)", async (t) => {
  const { tmp, store, executor, client } = await makeExecutor(t);
  const session = await client.createSession({ title: "long session", workspace: tmp });
  const entry = client.sessions.get(session.id);
  for (let i = 0; i < 250; i++) {
    entry.messages.push({ id: `msg_seed${i}`, type: i % 2 ? "assistant" : "user", text: `seed ${i}`, content: [], time: { created: Date.now() - 10000 } });
  }
  const { task } = store.create({ title: "Long session task", instruction: "final prompt on a long session" });
  store.update(task.id, (x) => { x.sessionID = session.id; });
  executor.enqueue(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "succeeded");
  assert.match(done.result.text, /final prompt on a long session/);
});

test("operator default agent/model apply only when the task omits them", async (t) => {
  const tmp = await makeTmpDir(t);
  const store = new TaskStore(null);
  const client = new FakeOpenCodeClient();
  const executor = new TaskExecutor({
    store,
    events: new EventBus(),
    client,
    retryBaseMs: 5,
    defaultTimeoutMs: 60000,
    defaultAgent: "build",
    defaultModel: { id: "muse-ember-1.1-free", providerID: "opencode", variant: "max" },
  });
  executor.start();
  t.after(() => executor.stop());

  // Task without agent/model inherits the operator defaults at session creation.
  const { task: plain } = store.create({ title: "Defaults", instruction: "use defaults", workspace: tmp });
  executor.enqueue(plain.id);
  const donePlain = await executor.whenSettled(plain.id, 5000);
  assert.equal(donePlain.status, "succeeded");
  const plainSession = client.sessions.get(donePlain.sessionID).session;
  assert.equal(plainSession.agent, "build");
  assert.deepEqual(plainSession.model, { id: "muse-ember-1.1-free", providerID: "opencode", variant: "max" });

  // Explicit per-task agent/model always wins over the defaults.
  const { task: explicit } = store.create({
    title: "Explicit",
    instruction: "use mine",
    workspace: tmp,
    agent: "plan",
    model: { id: "other-model", providerID: "other-provider" },
  });
  executor.enqueue(explicit.id);
  const doneExplicit = await executor.whenSettled(explicit.id, 5000);
  assert.equal(doneExplicit.status, "succeeded");
  const explicitSession = client.sessions.get(doneExplicit.sessionID).session;
  assert.equal(explicitSession.agent, "plan");
  assert.deepEqual(explicitSession.model, { id: "other-model", providerID: "other-provider" });
});

test("extractAssistantResult surfaces provider/model and executor prefixes provider transport errors with them", async (t) => {
  const extracted = extractAssistantResult([
    {
      id: "msg_err",
      type: "assistant",
      model: { id: "gemini-3.5-flash", providerID: "gemini-proxy" },
      finish: "error",
      error: { type: "provider.transport", message: "ECONNREFUSED: Unable to connect. Is the computer able to access the url?" },
      content: [],
      time: { created: 1, completed: 2 },
    },
  ]);
  assert.equal(extracted.modelId, "gemini-3.5-flash");
  assert.equal(extracted.providerID, "gemini-proxy");

  class ErrorFinishClient extends FakeOpenCodeClient {
    async prompt(sessionID, text) {
      const entry = this._require(sessionID);
      entry.messages.push({ id: "msg_u1", type: "user", text, time: { created: Date.now() } });
      entry.messages.push({
        id: "msg_a1",
        type: "assistant",
        model: { id: "gemini-3.5-flash", providerID: "gemini-proxy" },
        finish: "error",
        error: { type: "provider.transport", message: "ECONNREFUSED: Unable to connect. Is the computer able to access the url?" },
        content: [],
        time: { created: Date.now(), completed: Date.now() },
      });
      entry.busy = false;
      return { id: "msg_u1" };
    }
  }
  const store = new TaskStore(null);
  const executor = new TaskExecutor({ store, events: new EventBus(), client: new ErrorFinishClient(), retryBaseMs: 5, defaultTimeoutMs: 60000 });
  executor.start();
  t.after(() => executor.stop());
  const { task } = store.create({ title: "Provider down", instruction: "never lands", maxAttempts: 1 });
  executor.enqueue(task.id);
  const done = await executor.whenSettled(task.id, 5000);
  assert.equal(done.status, "failed");
  assert.match(done.error.message, /^\[gemini-proxy\/gemini-3\.5-flash\] ECONNREFUSED/);
});

test("sending instruction while running is rejected", async (t) => {
  const { store, executor } = await makeExecutor(t);
  const { task } = store.create({ title: "Busy", instruction: "work" });
  executor.enqueue(task.id);
  // Deterministically mark running without depending on fake timing:
  if (store.get(task.id).status === "queued") {
    store.update(task.id, (x) => { x.status = "running"; });
  }
  if (store.get(task.id).status === "running") {
    assert.throws(() => executor.sendInstruction(task.id, "too soon"), /wait for it to finish/);
  }
  await executor.whenSettled(task.id, 5000).catch(() => {});
});
