import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { makeServer, makeTmpDir, api, waitFor, TOKENS } from "../test-support/helpers.js";

test("health is public and minimal; API requires auth", async (t) => {
  const { baseUrl } = await makeServer(t);
  const health = await api(baseUrl, "/health");
  assert.equal(health.status, 200);
  assert.equal(health.json.status, "ok");
  assert.equal(health.json.opencode, undefined, "public health must not leak internals");

  assert.equal((await api(baseUrl, "/api/tasks")).status, 401);
  assert.equal((await api(baseUrl, "/api/tasks", { token: "wrong-token-123456789" })).status, 401);
  assert.equal((await api(baseUrl, "/api/tasks", { token: TOKENS.viewer })).status, 200);
});

test("viewer cannot create tasks; operator can and result is captured", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  const body = { title: "Integration", instruction: "Build the thing", workspace: tmp };
  const denied = await api(baseUrl, "/api/tasks", { token: TOKENS.viewer, method: "POST", body });
  assert.equal(denied.status, 403);

  const created = await api(baseUrl, "/api/tasks", { token: TOKENS.operator, method: "POST", body });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const taskId = created.json.task.id;
  assert.ok(taskId.startsWith("tsk_"));

  const bad = await api(baseUrl, "/api/tasks", { token: TOKENS.operator, method: "POST", body: { title: "x", instruction: "y", root: true } });
  assert.equal(bad.status, 400);

  const result = await waitFor(async () => {
    const r = await api(baseUrl, `/api/tasks/${taskId}/result`, { token: TOKENS.viewer });
    return r.json.status === "succeeded" ? r.json : null;
  });
  assert.match(result.result.text, /Build the thing/);
  assert.equal(result.result.tools[0].name, "fake.echo");

  const summary = await api(baseUrl, "/api/tasks/summary", { token: TOKENS.viewer });
  assert.equal(summary.json.counts.succeeded, 1);
});

test("idempotent create returns the same task", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  const body = { title: "Once", instruction: "only once", workspace: tmp, idempotencyKey: "key-1" };
  const first = await api(baseUrl, "/api/tasks", { token: TOKENS.operator, method: "POST", body });
  const second = await api(baseUrl, "/api/tasks", { token: TOKENS.operator, method: "POST", body });
  assert.equal(second.status, 200);
  assert.equal(second.json.deduplicated, true);
  assert.equal(second.json.task.id, first.json.task.id);
});

test("nonexistent workspace and workspace-root restriction are enforced", async (t) => {
  const wsRoot = await makeTmpDir(t, "ajax-ws-");
  const { baseUrl } = await makeServer(t, { env: { AJAX_WORKSPACE_ROOTS: wsRoot } });
  const missing = await api(baseUrl, "/api/tasks", {
    token: TOKENS.operator, method: "POST",
    body: { title: "x", instruction: "y", workspace: path.join(wsRoot, "does-not-exist") },
  });
  assert.equal(missing.status, 400);
  const outside = await api(baseUrl, "/api/tasks", {
    token: TOKENS.operator, method: "POST",
    body: { title: "x", instruction: "y", workspace: path.dirname(wsRoot) },
  });
  assert.equal(outside.status, 403);
});

test("follow-up instruction, cancel and retry endpoints follow the state machine", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  const created = await api(baseUrl, "/api/tasks", {
    token: TOKENS.operator, method: "POST",
    body: { title: "Loop", instruction: "first pass", workspace: tmp },
  });
  const taskId = created.json.task.id;
  await waitFor(async () => (await api(baseUrl, `/api/tasks/${taskId}`, { token: TOKENS.viewer })).json.task.status === "succeeded");

  const follow = await api(baseUrl, `/api/tasks/${taskId}/instructions`, {
    token: TOKENS.operator, method: "POST", body: { text: "second pass" },
  });
  assert.equal(follow.status, 202);
  const result2 = await waitFor(async () => {
    const r = await api(baseUrl, `/api/tasks/${taskId}/result`, { token: TOKENS.viewer });
    return r.json.status === "succeeded" && /second pass/.test(r.json.result?.text ?? "") ? r.json : null;
  });
  assert.match(result2.result.text, /second pass/);

  const cancelDone = await api(baseUrl, `/api/tasks/${taskId}/cancel`, { token: TOKENS.operator, method: "POST", body: {} });
  assert.equal(cancelDone.status, 409, "cannot cancel a succeeded task");
});

test("SSE replays task events including success", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  const created = await api(baseUrl, "/api/tasks", {
    token: TOKENS.operator, method: "POST",
    body: { title: "Streamed", instruction: "stream me", workspace: tmp },
  });
  const taskId = created.json.task.id;
  await waitFor(async () => (await api(baseUrl, `/api/tasks/${taskId}`, { token: TOKENS.viewer })).json.task.status === "succeeded");

  const res = await fetch(`${baseUrl}/api/tasks/${taskId}/events`, {
    headers: { Authorization: `Bearer ${TOKENS.viewer}` },
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/event-stream/);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline && !buf.includes("task.succeeded")) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => {});
  assert.match(buf, /task\.created/);
  assert.match(buf, /task\.succeeded/);
});

test("SSE frames are unnamed so browser EventSource.onmessage fires", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  const created = await api(baseUrl, "/api/tasks", {
    token: TOKENS.operator, method: "POST",
    body: { title: "EventSource", instruction: "stream via eventsource", workspace: tmp },
  });
  const taskId = created.json.task.id;
  await waitFor(async () => (await api(baseUrl, `/api/tasks/${taskId}`, { token: TOKENS.viewer })).json.task.status === "succeeded");

  // API tokens must never appear in URLs: ?token= is rejected, ?ticket= works.
  const tokenQuery = await api(baseUrl, `/api/tasks/${taskId}/events?token=${TOKENS.viewer}`);
  assert.equal(tokenQuery.status, 401);
  assert.equal((await api(baseUrl, "/api/sse-ticket", { method: "POST", body: {} })).status, 401);
  const ticketRes = await api(baseUrl, "/api/sse-ticket", { token: TOKENS.viewer, method: "POST", body: {} });
  assert.equal(ticketRes.status, 200);
  assert.equal(typeof ticketRes.json.ticket, "string");
  assert.ok(!ticketRes.json.ticket.includes(TOKENS.viewer));

  const res = await fetch(`${baseUrl}/api/tasks/${taskId}/events?ticket=${ticketRes.json.ticket}`, {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(res.status, 200);
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline && !raw.includes('"task.succeeded"')) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value, { stream: true });
  }
  await reader.cancel().catch(() => {});
  assert.match(raw, /task\.created/);
  assert.match(raw, /task\.succeeded/);
  // Browsers only dispatch unnamed frames to EventSource.onmessage; a named
  // `event:` line would silently break dashboard live updates.
  assert.ok(!/(^|\n)event:/.test(raw), "SSE frames must not carry an event: line");
});

test("file endpoints enforce roots and sensitive-file denial; sessions proxy works", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  fs.writeFileSync(path.join(tmp, "note.txt"), "permitted content", "utf8");
  fs.writeFileSync(path.join(tmp, ".env"), "TOKEN=secret", "utf8");

  const created = await api(baseUrl, "/api/tasks", {
    token: TOKENS.operator, method: "POST",
    body: { title: "Files", instruction: "touch files", workspace: tmp },
  });
  const taskId = created.json.task.id;
  await waitFor(async () => (await api(baseUrl, `/api/tasks/${taskId}`, { token: TOKENS.viewer })).json.task.status === "succeeded");

  const read = await api(baseUrl, `/api/files/read?taskId=${taskId}&path=${encodeURIComponent("note.txt")}`, { token: TOKENS.viewer });
  assert.equal(read.status, 200, JSON.stringify(read.json));
  assert.equal(read.json.content, "permitted content");

  const traversal = await api(baseUrl, `/api/files/read?path=${encodeURIComponent(path.join(tmp, "..", "outside.txt"))}`, { token: TOKENS.viewer });
  assert.equal(traversal.status, 403);
  const sensitive = await api(baseUrl, `/api/files/read?path=${encodeURIComponent(".env")}`, { token: TOKENS.viewer });
  assert.equal(sensitive.status, 403);

  const sessions = await api(baseUrl, "/api/sessions", { token: TOKENS.viewer });
  assert.equal(sessions.status, 200);
  assert.ok(sessions.json.sessions.some((s) => s.id.startsWith("ses_fake")));
});

test("audit endpoint is admin-only and records actions", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  await api(baseUrl, "/api/tasks", {
    token: TOKENS.operator, method: "POST",
    body: { title: "Audited", instruction: "log me", workspace: tmp },
  });
  assert.equal((await api(baseUrl, "/api/audit", { token: TOKENS.viewer })).status, 403);
  const audit = await api(baseUrl, "/api/audit", { token: TOKENS.admin });
  assert.equal(audit.status, 200);
  assert.ok(audit.json.entries.some((e) => e.action === "task.create"));
  assert.ok(!JSON.stringify(audit.json.entries).includes(TOKENS.operator), "tokens must never appear in audit log");
});

test("dashboard is served", async (t) => {
  const { baseUrl } = await makeServer(t);
  const res = await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(5000) });
  assert.equal(res.status, 200);
  assert.match(await res.text(), /AJAX/);
});

async function mcpCall(baseUrl, token, method, params, id = 1) {
  return api(baseUrl, "/mcp", { token, method: "POST", body: { jsonrpc: "2.0", id, method, params } });
}

test("MCP over HTTP: initialize, tools/list, role-gated tools/call", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  const init = await mcpCall(baseUrl, TOKENS.operator, "initialize", { protocolVersion: "2025-03-26" });
  assert.equal(init.json.result.serverInfo.name, "ajax-bridge");
  assert.equal(init.json.result.protocolVersion, "2025-03-26");

  const list = await mcpCall(baseUrl, TOKENS.operator, "tools/list", {}, 2);
  const names = list.json.result.tools.map((tool) => tool.name);
  for (const expected of ["ajax_create_task", "ajax_list_tasks", "ajax_get_task", "ajax_send_instruction", "ajax_get_result", "ajax_list_events", "ajax_read_file", "ajax_list_sessions", "ajax_get_system_status"]) {
    assert.ok(names.includes(expected), `missing tool ${expected}`);
  }

  const status = await mcpCall(baseUrl, TOKENS.viewer, "tools/call", { name: "ajax_get_system_status", arguments: {} }, 7);
  assert.equal(status.json.result.isError, false, JSON.stringify(status.json));
  assert.equal(status.json.result.structuredContent.ajax.service, "ajax-bridge");
  assert.equal(status.json.result.structuredContent.opencode.ok, true);
  assert.equal(typeof status.json.result.structuredContent.tasks.succeeded, "number");

  const viewerDenied = await mcpCall(baseUrl, TOKENS.viewer, "tools/call", {
    name: "ajax_create_task", arguments: { title: "no", instruction: "no" },
  }, 3);
  assert.equal(viewerDenied.json.result.isError, true);

  const created = await mcpCall(baseUrl, TOKENS.operator, "tools/call", {
    name: "ajax_create_task", arguments: { title: "Via MCP", instruction: "mcp task body", workspace: tmp },
  }, 4);
  assert.equal(created.json.result.isError, false, JSON.stringify(created.json));
  const taskId = created.json.result.structuredContent.task.id;

  const result = await waitFor(async () => {
    const r = await mcpCall(baseUrl, TOKENS.viewer, "tools/call", { name: "ajax_get_result", arguments: { taskId } }, 5);
    return r.json.result.structuredContent?.status === "succeeded" ? r.json.result.structuredContent : null;
  });
  assert.match(result.result.text, /mcp task body/);

  const unknown = await mcpCall(baseUrl, TOKENS.operator, "no/such/method", {}, 6);
  assert.equal(unknown.json.error.code, -32601);

  // Streamable-HTTP transport compliance for remote (ChatGPT/tunnel) clients:
  // newest protocol version negotiates, tools carry safety annotations,
  // GET is 405 (stateless), unsupported version header is 400, foreign
  // Origin is 403.
  const init1125 = await mcpCall(baseUrl, TOKENS.operator, "initialize", { protocolVersion: "2025-11-25" }, 8);
  assert.equal(init1125.json.result.protocolVersion, "2025-11-25");
  const listTask = list.json.result.tools.find((tool) => tool.name === "ajax_list_tasks");
  assert.equal(listTask.annotations.readOnlyHint, true);
  const createTool = list.json.result.tools.find((tool) => tool.name === "ajax_create_task");
  assert.equal(createTool.annotations.readOnlyHint, false);
  assert.equal(createTool.title, "Create AJAX task");

  const getMcp = await api(baseUrl, "/mcp", { token: TOKENS.operator });
  assert.equal(getMcp.status, 405);

  const badVersion = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKENS.operator}`, "Content-Type": "application/json", "MCP-Protocol-Version": "1999-01-01" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping", params: {} }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(badVersion.status, 400);

  const evilOrigin = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKENS.operator}`, "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 10, method: "ping", params: {} }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(evilOrigin.status, 403);
});
