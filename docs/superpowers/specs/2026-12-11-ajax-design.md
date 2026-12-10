# AJAX — AI-to-Developer Communication Bridge: Design

Status: approved by project brief (requirements A–F). Date: 2026-12-11.
Location: `D:\AJAX` — standalone project, not part of SEAI.

## Purpose

Let ChatGPT (planner/evaluator) and OpenCode (executor) exchange instructions,
task information, execution results and permitted files through one local,
authenticated bridge, in a loop:

ChatGPT prepares task → AJAX stores it → AJAX delivers it to an OpenCode
session → OpenCode executes with its configured model/MCPs → AJAX captures the
result → ChatGPT retrieves and evaluates it → repeats.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| Runtime | Node.js ≥20, ESM, **zero npm dependencies** | Runs offline, nothing to install, `node --test` built in |
| API | `node:http` hand-rolled router | No framework needed for this surface; explicit routing/validation |
| Persistence | JSON file store (`data/tasks.json`), atomic tmp+rename writes, debounced | No native deps (no SQLite build risk); store interface is isolated for later swap |
| Audit | Append-only JSONL (`data/audit.jsonl`), secrets/prompts never logged | Forensics without leaking content |
| OpenCode | HTTP client for the **V2 server API** (`opencode serve`), no hardcoded model/provider | Model/agent are optional pass-through per task; OpenCode's own config decides |
| OpenCode discovery | `OPENCODE_BASE_URL`, or `auto` = parse `opencode service status`, or run `opencode serve` yourself | Works with the background service or a dedicated serve process |
| Execution | Internal queue, configurable concurrency, prompt → wait → collect messages → extract result | Prompt returns when queued (V2), so AJAX must wait and then read messages |
| Recovery | On boot, `running` tasks are re-queued (at-least-once, documented); retry with backoff up to `maxAttempts` | Survives AJAX restarts; duplicate prompt risk is explicit |
| Events | SSE on AJAX (`/api/events`, `/api/tasks/:id/events`) + best-effort bridge of OpenCode `/api/event` tool/execution events | Real-time for dashboard and ChatGPT-side polling/streaming |
| ChatGPT boundary | Remote MCP (JSON-RPC over HTTP, `POST /mcp`) **plus** stdio MCP for local clients | ChatGPT cannot reach localhost; the MCP endpoint is designed to sit behind an operator-run HTTPS tunnel/proxy. Stdio serves OpenCode/local MCP hosts today |
| Auth | Bearer API tokens per role (admin/operator/viewer), SHA-256 + timing-safe compare, key IDs in logs | Simple, revocable, no passwords/sessions to manage |
| Binding | `127.0.0.1` by default; non-loopback requires `AJAX_ALLOW_REMOTE=1` and tokens | Fail-closed remote exposure |
| Dashboard | Static vanilla HTML/CSS/JS served by AJAX | No build step |
| Tests | `node:test`, fake OpenCode client + real-HTTP integration tests | Fast, deterministic; live OpenCode smoke test is manual (`docs/OPERATIONS.md`) |

## Components

- `src/config.js` — env + `.env.local` loading, validation, bind guard.
- `src/auth.js` — token parsing/hashing, role ranks, `requireRole`.
- `src/validate.js` — request validators and limits.
- `src/store.js` — task persistence, history, idempotency keys.
- `src/events.js` — in-process event bus + per-task history/replay.
- `src/audit.js` — redacting audit logger.
- `src/files.js` — contained file listing/reading under permitted roots.
- `src/opencode-client.js` — V2 client (`/api/info`, session CRUD, prompt, wait,
  messages, interrupt, active, event stream) + `FakeOpenCodeClient`.
- `src/executor.js` — queue, dispatch, retry/backoff, interrupt, recovery.
- `src/mcp.js` — transport-agnostic MCP tool core (JSON-RPC 2.0).
- `src/server.js` — REST + SSE + MCP-over-HTTP + dashboard hosting.
- `src/mcp-stdio.js` — stdio MCP front-end that calls AJAX over HTTP.
- `src/cli.js` — `ajax serve|init|doctor`.
- `public/` — dashboard.

## Data flow (one task)

1. `POST /api/tasks` (operator+) → validated, stored `queued`, event emitted.
2. Executor creates/reuses an OpenCode session at `location.directory = workspace`,
   sends `POST /api/session/:id/prompt {text: instruction}` → task `running`.
3. Executor `POST .../wait` (with polling fallback on `/api/session/active`
   and messages), bridges OpenCode tool events into task events.
4. Executor reads messages, extracts last assistant text/tool summary →
   task `succeeded` (or `failed` with error; auto-retry per policy).
5. ChatGPT polls `GET /api/tasks/:id/result` or streams SSE, evaluates, then
   `POST /api/tasks/:id/instructions` for a follow-up on the same session.

## Security invariants

- No shell execution endpoint in AJAX. Shells happen only inside OpenCode
  sessions, governed by OpenCode's own permissions.
- File reads are contained to permitted roots, traversal/symlink-safe,
  credential-like filenames denied, size-capped, and audited.
- Tokens are never stored in the task store or audit log (only key IDs).
- Remote binding fails closed without explicit opt-in.

## Out of scope (v1)

Multi-user accounts/UI login (tokens instead), database (JSON store),
ChatGPT-side hosting (AJAX only defines the MCP boundary; the operator
provides HTTPS reachability), billing/usage metering.
