# AJAX — AI-to-Developer Communication Bridge

AJAX lets **ChatGPT** (planner/evaluator) and **OpenCode** (executor) exchange
instructions, task information, execution results and permitted files through
one local, authenticated bridge:

```
ChatGPT prepares a task
  → AJAX receives & stores it            (REST API / MCP tools)
  → AJAX delivers it to an OpenCode session   (OpenCode V2 server API)
  → OpenCode executes with its configured model & MCPs
  → AJAX captures the result             (messages → assistant text + tools)
  → ChatGPT retrieves & evaluates the result  (REST / MCP / SSE)
  → ChatGPT sends the next instruction   (same session, context preserved)
  → …until the objective is achieved
```

AJAX is a standalone project in `D:\AJAX`. It is **not** part of SEAI or any
other project, and it works exclusively inside this directory (runtime data
in `data/`, git-ignored).

## Quick start

Requirements: Node.js ≥ 20 and OpenCode (for real execution).

```powershell
cd D:\AJAX
npm run init        # generates .env.local with admin/operator/viewer tokens
npm run doctor      # validates config + checks OpenCode reachability
npm start           # http://127.0.0.1:8787/
```

1. Start OpenCode's server — **recommended: a dedicated server with a pinned
   password** (a dedicated `serve` otherwise generates a random password and
   prints it once to its log):

   ```powershell
   $env:OPENCODE_SERVER_PASSWORD = "choose-a-password"
   opencode serve --hostname 127.0.0.1 --port 4096
   ```

   …then set `OPENCODE_BASE_URL=http://127.0.0.1:4096` and the same
   `OPENCODE_SERVER_PASSWORD` in AJAX's `.env.local`.
   (`OPENCODE_BASE_URL=auto` discovers the background service via
   `opencode service status`, but that service requires auth over raw HTTP —
   see [`docs/OPERATIONS.md`](docs/OPERATIONS.md).)
2. Open the dashboard at `http://127.0.0.1:8787/`, paste your token, and
   create a task (title, instruction, absolute workspace path).
3. Or call the API directly — see [`examples/tasks.http`](examples/tasks.http).

**One-word startup (Windows PowerShell):** once the profile function is
registered (see `scripts/AJAX.ps1`), typing `AJAX` in any new PowerShell
terminal starts the OpenCode dependency and the AJAX backend in the
background (hidden, no extra windows, no browser) and prints status:

```
AJAX
Communication Bridge: ONLINE
OpenCode Connection: CONNECTED
MCP Server: CONNECTED
Task Engine: READY
```

`AJAX status` shows status without starting anything; `AJAX stop` stops the
launcher-started processes. AJAX is also registered as the `ajax` MCP server
in OpenCode's user-level config (`opencode mcp list`), so OpenCode sessions
in any project can call its tools natively; the stdio front-end auto-starts
the AJAX backend on first tool use if it is not running.

Offline demo without OpenCode: set `AJAX_MOCK_OPENCODE=1` — a fake OpenCode
client echoes tasks back as results (used by the test suite).

## Interfaces

| Interface | Endpoint | Auth | Purpose |
|---|---|---|---|
| Dashboard | `GET /` | local session cookie (loopback) or token in UI | minimal command view: active-task progress + ETA estimate, one goal box for new tasks, compact task list; sessions, task detail/files and audit (admin) tucked one click away |
| REST API | `/api/tasks…`, `/api/sessions…`, `/api/files…` | Bearer token, role-based | task CRUD, instructions, retry/cancel/interrupt, results, files, audit, config |
| Event stream | `GET /api/events`, `GET /api/tasks/:id/events` | Bearer (or `?token=` for EventSource) | SSE with `Last-Event-ID` replay |
| Remote MCP | `POST /mcp` | Bearer token | **The ChatGPT boundary** — `tools/list`, `tools/call` (see below) |
| Local MCP | `ajax-mcp` (stdio) | token via env | same tools for OpenCode/local MCP hosts, forwards to `POST /mcp` |

Full reference: [`docs/API.md`](docs/API.md) · machine-readable:
`GET /api/openapi.json` (auth required).

### Command dashboard (the `/` view)

The main view contains only three things: a progress bar for the currently
active task, one **New task** goal box, and a compact task list (running and
recent tasks with status + timestamps; click one for details, follow-up,
result, files). Sessions and the audit log live under a collapsed
“Console” disclosure — nothing was removed, only tucked away.

- **ETA estimate.** OpenCode exposes no percent-complete, so the bar shows
  elapsed / estimated-total capped at 95% while running. The estimate is the
  median `startedAt → finishedAt` duration of previously *succeeded* tasks
  on this server, shown with its middle-50% range and sample count
  (“estimate · median of N completed tasks”). With 1–2 samples the range is
  widened ×½–×2 and labelled low-confidence; with none it shows
  **Estimating** with an indeterminate bar — never an invented ETA.
  Logic: `public/progress.js` (inlined verbatim into `public/app.js`).
- **New task.** Type a goal, press **Run task** (or Ctrl+Enter). The goal
  becomes the instruction; the title defaults to its first line. Workspace,
  agent, model/provider, attempts and timeout sit under **Options** and are
  omitted when blank, so the configured defaults
  (`AJAX_DEFAULT_AGENT` / `AJAX_DEFAULT_MODEL_*`) apply as before. The
  returned task status is shown under the box. Logic: `public/task-form.js`.
- **Sign-in.** On a loopback-bound server the dashboard obtains a session
  automatically: `POST /api/dashboard/bootstrap` (same-origin, loopback
  client only) exchanges the server's *own* configured operator credential
  for an opaque **HttpOnly, SameSite=Strict** cookie — the secret never
  reaches the browser (no JS, storage, URL, log, or response ever contains
  it). Cookie-authenticated mutations require an `X-AJAX-Dashboard` header
  (CSRF), roles are enforced exactly as with bearer tokens, `/mcp` never
  accepts the cookie, and bootstrap is refused entirely when the server is
  not loopback-bound or no operator token is configured — in those cases
  the token field remains as the fallback. Bearer auth for MCP/other
  clients is unchanged.
- **Desktop notifications (opt-in, off by default).** The header toggle
  asks the browser for `Notification` permission (works on
  `http://127.0.0.1` as a secure context). When granted, you get one
  notification per task event — started, completed, failed, cancelled,
  retry-scheduled — deduplicated across the SSE stream and polling
  (`public/notifications.js`); clicking one focuses the dashboard and opens
  that task. Until permission is granted nothing is sent.

No restart is required for an already-running instance to show the new
dashboard: the server reads `public/` assets from disk per request, and
`app.js` is self-contained (the logic modules are inlined verbatim, with a
parity test in `test/dashboard.test.js`).

### ChatGPT integration — read this

**ChatGPT cannot access `http://127.0.0.1:8787` directly.** AJAX therefore
exposes a standard remote MCP endpoint (`POST /mcp`, JSON-RPC 2.0) that you
make reachable over HTTPS with infrastructure *you* control (Cloudflare
Tunnel, Tailscale Funnel, or an HTTPS reverse proxy), then register as a
ChatGPT connector/MCP server. Setup, token choice, and security checklist:
[`docs/CHATGPT_MCP.md`](docs/CHATGPT_MCP.md).

MCP tools: `ajax_health`, `ajax_create_task`, `ajax_list_tasks`,
`ajax_get_task`, `ajax_get_result`, `ajax_send_instruction`,
`ajax_retry_task`, `ajax_cancel_task`, `ajax_list_events`,
`ajax_list_sessions`, `ajax_list_files`, `ajax_read_file`,
`ajax_screenshot_desktop`.

**Desktop screenshot (`ajax_screenshot_desktop`, operator+).** When the user
explicitly asks ChatGPT for a screenshot, this tool captures the real
desktop of the machine running AJAX — reusing Awayeyes'
`agent/screen.py` (mss grab with a Pillow ImageGrab fallback, PNG/JPEG,
monitor/region support) via Awayeyes' venv Python — and returns it as a
standard MCP `image` content block (`{type:"image", data, mimeType}`) with
metadata-only `structuredContent`. It is capture-on-explicit-request only:
no background/periodic capture, no REST endpoint, no persistence, and
screenshot bytes are never logged/audited. Disable with
`AJAX_SCREENSHOT_ENABLED=0` (see `.env.example` for
`AJAX_AWAYEYES_ROOT` / `AJAX_SCREENSHOT_PYTHON` /
`AJAX_SCREENSHOT_MAX_BYTES` overrides). If Awayeyes or its Python is
unavailable, or the server runs in a non-interactive session where GDI
capture fails, the tool returns a `screenshot_unavailable` tool error
instead of an image.

## Configuration

Copy `.env.example` to `.env.local` (or run `npm run init`). Key variables:

| Variable | Default | Meaning |
|---|---|---|
| `AJAX_HOST` / `AJAX_PORT` | `127.0.0.1` / `8787` | Bind address (loopback by default) |
| `AJAX_ALLOW_REMOTE` | `0` | Must be `1` to bind a non-loopback host |
| `AJAX_ADMIN_TOKEN` / `AJAX_OPERATOR_TOKEN` / `AJAX_VIEWER_TOKEN` | — | Role tokens (≥16 chars). Roles rank viewer < operator < admin |
| `OPENCODE_BASE_URL` | `auto` | `auto` (discover background service) or an explicit `http://127.0.0.1:4096` |
| `OPENCODE_SERVER_PASSWORD` | — | Only if your OpenCode server requires Basic auth |
| `AJAX_DEFAULT_AGENT` / `AJAX_DEFAULT_MODEL_ID` + `AJAX_DEFAULT_PROVIDER_ID` (+ `AJAX_DEFAULT_MODEL_VARIANT`) | — | Optional defaults for tasks that omit `agent`/`model` (applied at session creation; per-task values win). Without them, no-model tasks inherit the workspace's ambient OpenCode config default, which may be an unreachable local provider |
| `AJAX_WORKSPACE_ROOTS` | any existing dir | Comma-separated allowlist for task workspaces |
| `AJAX_FILE_ROOTS` | task workspaces | Comma-separated allowlist for file endpoints |
| `AJAX_MAX_CONCURRENT` | `2` | Parallel task executions |
| `AJAX_TASK_TIMEOUT_MS` | `1800000` (30 min) | Per-attempt execution timeout |
| `AJAX_DATA_DIR` | `data` | Task store + audit log location |
| `AJAX_MOCK_OPENCODE` | `0` | `1` = fake OpenCode (demo/tests) |

## Roles & security (summary)

- **viewer** — read tasks/results/events/sessions/files.
- **operator** — viewer + create tasks, instructions, retry/cancel/interrupt, direct session prompts.
- **admin** — operator + delete tasks, read audit log & config.
- Binds to loopback by default; remote binding fails closed without
  `AJAX_ALLOW_REMOTE=1`. There is **no shell endpoint** in AJAX — shells only
  happen inside OpenCode sessions under OpenCode's own permissions. File
  reads are contained to permitted roots, traversal/symlink-safe, denied for
  credential-like files, size-capped, and audited. Tokens are never logged
  (only role + key fingerprint). Details: [`docs/SECURITY.md`](docs/SECURITY.md).

## Development

Zero npm dependencies — Node ≥20 stdlib only.

```powershell
npm test            # node:test — auth/config, store/files, executor (fake OpenCode), HTTP+SSE+MCP integration
npm run doctor      # config + OpenCode reachability check
```

Architecture & design decisions: [`docs/superpowers/specs/2026-12-11-ajax-design.md`](docs/superpowers/specs/2026-12-11-ajax-design.md)
· Operations/troubleshooting: [`docs/OPERATIONS.md`](docs/OPERATIONS.md)

## Project layout

```
D:\AJAX\
  src/        config, auth, validate, store, events, audit, files,
              opencode-client (+fake), executor, mcp, server, runtime, cli, mcp-stdio
  public/     dashboard (static, no build step)
  test/       node:test suites
  docs/       API, ChatGPT MCP, security, operations, design spec
  examples/   tasks.http, demo workspace
  data/       runtime state (git-ignored): tasks.json, audit.jsonl
```
