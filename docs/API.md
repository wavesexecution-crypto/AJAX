# AJAX API reference

Base URL (default): `http://127.0.0.1:8787`
Auth: `Authorization: Bearer <token>` or `X-API-Key: <token>` on every
`/api/*` route (except minimal `GET /health`). Roles rank
**viewer < operator < admin**. Errors are JSON:
`{ "error": { "code": "...", "message": "...", "details": ... } }`.

Machine-readable version: `GET /api/openapi.json` (viewer+).

## Health

| Method & path | Role | Description |
|---|---|---|
| `GET /health` | public | `{status, service, version}` only — no internals |
| `GET /api/health?detail=1` | viewer+ for detail | adds OpenCode ping, task counts, uptime |

## Tasks

Task statuses: `queued → running → succeeded | failed | cancelled`
(failed tasks with attempts remaining auto-retry: back to `queued` with
`nextAttemptAt` backoff).

| Method & path | Role | Description |
|---|---|---|
| `POST /api/tasks` | operator+ | Create task. Body: `title`*, `instruction`*, `workspace` (abs path), `agent`, `model {id, providerID, variant?}`, `timeoutMs`, `maxAttempts`, `metadata` (≤8 KB), `idempotencyKey`. **201** new, **200** + `X-Idempotent-Replayed` on duplicate key. Unknown fields are rejected. |
| `GET /api/tasks?status=&limit=&offset=` | viewer+ | List, newest first. `limit` 1–200 (default 50). |
| `GET /api/tasks/summary` | viewer+ | `{total, counts}` by status |
| `GET /api/tasks/:id` | viewer+ | Full task: prompts, history, result, error, sessionID |
| `DELETE /api/tasks/:id` | admin | Delete a terminal task (cancel first if queued/running → 409) |
| `GET /api/tasks/:id/result` | viewer+ | `{taskId, status, result, error, finishedAt}` — `result.text` is the last assistant reply, `result.tools` the tool summary |
| `POST /api/tasks/:id/instructions` | operator+ | Body `{text}` — follow-up on the **same** OpenCode session. Only when terminal; 409 while queued/running. **202** |
| `POST /api/tasks/:id/retry` | operator+ | Re-queue failed/cancelled task (re-sends last prompt). **202** |
| `POST /api/tasks/:id/cancel` | operator+ | Cancel queued, or interrupt running session + mark cancelled |
| `POST /api/tasks/:id/interrupt` | operator+ | Interrupt the OpenCode session only (task state unchanged) |

### Task object (shape)

```json
{
  "id": "tsk_…", "title": "…", "instruction": "…initial prompt…",
  "status": "succeeded", "workspace": "D:\\path", "agent": null,
  "model": null, "sessionID": "ses_…", "attempts": 1, "maxAttempts": 3,
  "timeoutMs": null, "nextAttemptAt": null,
  "result": { "text": "…", "tools": [{"name": "read", "state": "completed"}],
              "finish": "stop", "messageId": "msg_…", "finishedAt": "…" },
  "error": null,
  "prompts": [{ "kind": "initial|followup", "text": "…", "at": "…" }],
  "history": [{ "ts": "…", "type": "task.created", "message": "…" }],
  "createdBy": { "role": "operator", "keyId": "operator:abcd1234" },
  "idempotencyKey": null, "metadata": null,
  "createdAt": "…", "updatedAt": "…", "startedAt": "…", "finishedAt": "…"
}
```

Errors are stored on the task (`error: {message, at}`) — execution failures
never throw at the API layer once the task exists.

## Events (SSE)

| Method & path | Role | Description |
|---|---|---|
| `GET /api/events` | viewer+ | All events |
| `GET /api/tasks/:id/events` | viewer+ | Events for one task (404 if task missing) |

- `Content-Type: text/event-stream`; each frame is unnamed (so
  `EventSource.onmessage` fires in browsers):
  `id: <seq>\ndata: {"seq":…,"ts":…,"type":…,"taskId":…,"data":{…}}\n\n`
- Replay: connect with `Last-Event-ID: <seq>` header (or `?after=<seq>`) to
  resume; without it, buffered history (last 1000 events) is replayed.
- Browsers' `EventSource` cannot set headers — exchange the API token for a
  short-lived ticket via `POST /api/sse-ticket` (viewer+, 5-minute expiry)
  and pass `?ticket=<ticket>` **on SSE endpoints only**. API tokens must
  never be placed in URLs. Prefer the `Authorization` header everywhere else.
- Types: `task.created`, `task.running`, `task.succeeded`, `task.failed`,
  `task.cancelled`, `task.retry`, `task.retry_scheduled`, `task.instruction`,
  `task.recovered`, `task.deleted`, plus bridged OpenCode events as
  `opencode.session.tool.called`, `opencode.session.execution.succeeded`, …
  (best-effort; execution correctness does not depend on them).
- Heartbeat comment every 25 s keeps proxies from idling the connection out.

## Sessions (direct OpenCode proxy)

AJAX-managed task sessions are primary; these endpoints manage standalone
sessions on the same OpenCode server. No model/provider is hardcoded —
`agent`/`model` are optional pass-throughs.

| Method & path | Role | Description |
|---|---|---|
| `GET /api/sessions?limit=` | viewer+ | `{sessions, active}` from OpenCode |
| `POST /api/sessions` | operator+ | Body `{title?, workspace?, agent?, model?}` → **201** `{session}` |
| `GET /api/sessions/:id` | viewer+ | Session info |
| `DELETE /api/sessions/:id` | admin | Delete session (204) |
| `POST /api/sessions/:id/prompt` | operator+ | Body `{text}` — queues a prompt (202). Completion is *not* tracked; poll `…/messages` |
| `POST /api/sessions/:id/interrupt` | operator+ | Interrupt session execution |
| `GET /api/sessions/:id/messages` | viewer+ | Session messages (oldest→newest, ≤200) |

## Files (permitted roots only)

Permitted roots = `AJAX_FILE_ROOTS` + the given task's workspace; if neither
is configured, AJAX's own tree (`D:\AJAX`). Relative paths resolve against
the first root. Traversal, symlink escapes, and credential-like names
(`.env*`, `*.pem|key|p12|pfx|kdbx`, `id_rsa*`, `*credential*`, `*secret*`)
are denied (403, audited).

| Method & path | Role | Description |
|---|---|---|
| `GET /api/files/roots?taskId=` | viewer+ | `{roots}` |
| `GET /api/files/list?path=.&taskId=` | viewer+ | `{path, entries:[{name,type,size,modifiedAt}]}` (≤500) |
| `GET /api/files/read?path=&taskId=` | viewer+ | `{path, size, modifiedAt, encoding: "utf8"\|"base64", content}` — 413 over `AJAX_MAX_FILE_BYTES` |

## Admin

| Method & path | Role | Description |
|---|---|---|
| `GET /api/audit?limit=` | admin | Audit entries, newest first (≤1000) |
| `GET /api/config` | admin | Safe config summary (roles + key fingerprints, never tokens) |

## MCP endpoint

`POST /mcp` — JSON-RPC 2.0 (stateless Streamable-HTTP style), same bearer
auth. Methods: `initialize`, `ping`, `tools/list`, `tools/call`;
notifications (`notifications/initialized`) get `202`. Tool-level failures
return `isError: true` results; protocol errors use JSON-RPC error codes.
Tool/result contract and the ChatGPT-facing deployment model:
[`CHATGPT_MCP.md`](CHATGPT_MCP.md).

One tool returns non-text content: **`ajax_screenshot_desktop`**
(operator+; args `{monitor?, format?: "jpeg"|"jpg"|"png", jpegQuality?,
maxWidth?, maxHeight?, region?: {x,y,width,height}}`). On success the
result is `{content: [{type:"text", text:<metadata JSON>},
{type:"image", data:<base64>, mimeType}], structuredContent:{screenshot:
{width,height,format,mimeType,sizeBytes,monitor,region,capturedAt}},
isError:false}`. Capture reuses Awayeyes' `agent/screen.py`; it happens
only on an explicit tool call, is never persisted or logged (audit records
metadata only), and fails closed with a `screenshot_unavailable` tool
error when Awayeyes/Python is missing or capture is disabled
(`AJAX_SCREENSHOT_ENABLED=0`). There is deliberately no REST screenshot
endpoint.

## Status codes used

400 validation · 401 unauthenticated · 403 role/root/sensitive-file denial ·
404 not found · 409 state conflict · 413 body/file too large ·
500 internal · 502 OpenCode error · 503 OpenCode unavailable · 504 task timeout
(the last three surface inside task results or on direct session calls).
