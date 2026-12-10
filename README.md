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
| Dashboard | `GET /` | token in UI | connection status, sessions, active/completed/failed tasks, live events, files, audit (admin) |
| REST API | `/api/tasks…`, `/api/sessions…`, `/api/files…` | Bearer token, role-based | task CRUD, instructions, retry/cancel/interrupt, results, files, audit, config |
| Event stream | `GET /api/events`, `GET /api/tasks/:id/events` | Bearer (or `?token=` for EventSource) | SSE with `Last-Event-ID` replay |
| Remote MCP | `POST /mcp` | Bearer token | **The ChatGPT boundary** — `tools/list`, `tools/call` (see below) |
| Local MCP | `ajax-mcp` (stdio) | token via env | same tools for OpenCode/local MCP hosts, forwards to `POST /mcp` |

Full reference: [`docs/API.md`](docs/API.md) · machine-readable:
`GET /api/openapi.json` (auth required).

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
`ajax_list_sessions`, `ajax_list_files`, `ajax_read_file`.

## Configuration

Copy `.env.example` to `.env.local` (or run `npm run init`). Key variables:

| Variable | Default | Meaning |
|---|---|---|
| `AJAX_HOST` / `AJAX_PORT` | `127.0.0.1` / `8787` | Bind address (loopback by default) |
| `AJAX_ALLOW_REMOTE` | `0` | Must be `1` to bind a non-loopback host |
| `AJAX_ADMIN_TOKEN` / `AJAX_OPERATOR_TOKEN` / `AJAX_VIEWER_TOKEN` | — | Role tokens (≥16 chars). Roles rank viewer < operator < admin |
| `OPENCODE_BASE_URL` | `auto` | `auto` (discover background service) or an explicit `http://127.0.0.1:4096` |
| `OPENCODE_SERVER_PASSWORD` | — | Only if your OpenCode server requires Basic auth |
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
