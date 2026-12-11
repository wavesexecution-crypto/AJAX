# AJAX operations

## Running

```powershell
cd D:\AJAX
npm run init       # first time only — creates .env.local (refuses to overwrite)
npm run doctor     # config + OpenCode reachability
npm start          # AJAX on http://127.0.0.1:8787/
```

Graceful shutdown: `Ctrl+C` / `SIGTERM` (flushes the task store, stops the
executor and the OpenCode event bridge).

## One-word launcher (`AJAX` command)

Register once (append to your PowerShell profile, marker-guarded):

```powershell
# >>> AJAX bridge command >>>
function AJAX { & 'D:\AJAX\scripts\AJAX.ps1' @args | Out-Null }
# <<< AJAX bridge command <<<
```

Then in any new PowerShell terminal, from any directory:

- `AJAX` — ensures OpenCode (dedicated `serve` on a free port with a pinned
  password if the configured endpoint is unreachable/`auto`), starts the
  AJAX backend hidden if not already running (duplicate-safe, port-conflict
  fallback persisted to `.env.local`), verifies health/MCP/task-engine, and
  prints the 5-line status block. No browser opens, no focus theft.
- `AJAX status` — probe only, starts nothing.
- `AJAX stop` — stops the AJAX backend and any launcher-started OpenCode
  server (tracked by pid files in `logs/`).

The backend also auto-starts on demand: OpenCode's `ajax` stdio MCP server
starts it (detached, hidden) on the first tool call if it is not running.

## Connecting to OpenCode

AJAX talks to the **OpenCode V2 server API**. No model or provider is
hardcoded anywhere in AJAX — sessions use OpenCode's configured default
agent/model unless a task specifies `agent`/`model` pass-throughs.

| Mode | `OPENCODE_BASE_URL` | How |
|---|---|---|
| Auto (default) | `auto` | AJAX runs `opencode service status` and parses the background-service URL (cached; re-discovered on connection failure). Note: the background service requires auth over raw HTTP (401) — the OpenCode CLI injects it internally for its own commands, but AJAX speaks raw HTTP, so auto mode only works if you also set `OPENCODE_PASSWORD`/`OPENCODE_SERVER_PASSWORD` to the service's password. **Recommended:** run a dedicated `opencode serve` with a pinned `OPENCODE_SERVER_PASSWORD` and point `OPENCODE_BASE_URL` at it (verified end-to-end). |
| Dedicated server | `http://127.0.0.1:4096` | Start with `opencode serve --hostname 127.0.0.1 --port 4096` (add `--cors` only if a browser origin other than AJAX's dashboard needs it) |
| Authenticated server | URL + `OPENCODE_SERVER_PASSWORD` | A dedicated `serve` generates a random password and prints it once to its log (`server password …`); set `OPENCODE_SERVER_PASSWORD=<pw>` in the server's environment *before* starting it to pin your own. AJAX sends HTTP Basic `opencode:<password>` (it also accepts the alias `OPENCODE_PASSWORD`) |

Optional: `AJAX_DEFAULT_AGENT`, `AJAX_DEFAULT_MODEL_ID` + `AJAX_DEFAULT_PROVIDER_ID`
(+ `AJAX_DEFAULT_MODEL_VARIANT`) pin the agent/model used when a task omits them.
Without this, session creation inherits OpenCode's ambient default resolved from
the **task workspace's** project config chain — which can silently select a
workspace-local provider (see Troubleshooting). Explicit per-task `agent`/`model`
always win; defaults apply only when a new session is created.

Verify with `npm run doctor` or `GET /api/health?detail=1` (shows
`opencode.ok/version/baseUrl`). If OpenCode is down, AJAX itself stays up:
task creation still works (tasks queue), execution attempts fail and retry
with backoff, and results record the connection error.

> API stability note: the V2 session/wait/event routes AJAX uses are marked
> experimental upstream. AJAX's client (`src/opencode-client.js`) normalizes
> `{data}`-wrapped responses defensively and falls back from the experimental
> `/wait` endpoint to polling `/api/session/active` + messages, so minor
> server changes degrade gracefully rather than breaking execution.

## Data & backup

Everything mutable lives in `AJAX_DATA_DIR` (default `D:\AJAX\data\`):

- `tasks.json` — full task store (atomic tmp+rename writes; on corruption at
  boot the bad file is renamed to `tasks.json.corrupt-<ts>` and AJAX starts
  empty with a console warning — restore from backup if that ever happens).
- `audit.jsonl` — append-only audit log.

Back up both files together. There is no migration framework yet (store
shape is versioned as `{version: 1, tasks: [...]}`).

## Restart recovery

On boot, tasks stuck in `running` are re-queued and will be **re-prompted**
(at-least-once semantics: the instruction may execute twice if AJAX died
mid-run). A `task.recovered` history entry + event marks this. Tasks in
`queued` (including pending retries whose time has passed) resume normally.

## Troubleshooting

| Symptom | Check |
|---|---|
| `npm start` refuses config | Run `npm run doctor`; messages name the exact env problem (missing/short tokens, non-loopback bind without `AJAX_ALLOW_REMOTE=1`, bad port/URL) |
| Dashboard shows OpenCode offline | `npm run doctor`; start `opencode serve` or check `OPENCODE_BASE_URL`; confirm the server responds: `opencode api get /api/info` |
| Tasks fail with `opencode_unavailable` | Same as above — also check `OPENCODE_SERVER_PASSWORD` if your serve requires auth |
| Task fails with `[provider/model] ECONNREFUSED …` | The OpenCode **provider** transport failed, not AJAX→OpenCode (the session was created and prompted fine; check `GET /api/sessions/:id/messages` for the assistant `error.type=provider.transport`). Typical cause: a no-model/no-agent task inherited the ambient default from the task workspace's nearest project config (e.g. `D:\.opencode\opencode.json` pinning a local proxy provider at `http://localhost:8081/v1` that is not running). Pin a known-good model per task, or set `AJAX_DEFAULT_AGENT` / `AJAX_DEFAULT_MODEL_ID` + `AJAX_DEFAULT_PROVIDER_ID` (+ optional `AJAX_DEFAULT_MODEL_VARIANT`) in `.env.local` so no-model tasks are predictable regardless of workspace, then restart AJAX. |
| Task hangs until timeout | OpenCode session may be waiting on a permission prompt in its UI — check the session in OpenCode, or interrupt via AJAX (`POST /api/tasks/:id/interrupt`) |
| `403 file_access_denied` | Path outside `AJAX_FILE_ROOTS`/task workspace, a symlink escape, or a credential-like filename (`.env`, `*.key`, …) — see `GET /api/files/roots` |
| `413` on file read | File exceeds `AJAX_MAX_FILE_BYTES` |
| ChatGPT connector can't reach AJAX | It must be a public HTTPS URL — see [`CHATGPT_MCP.md`](CHATGPT_MCP.md). Localhost URLs will never work from ChatGPT's side |
| SSE disconnects | Heartbeats run every 25 s; behind a proxy, disable proxy buffering/read-timeouts for `/api/events` and forward `Last-Event-ID` |

## Live smoke test (real OpenCode)

```powershell
# terminal 1: dedicated OpenCode server
opencode serve --hostname 127.0.0.1 --port 4096
# terminal 2: AJAX with that server pinned
$env:OPENCODE_BASE_URL="http://127.0.0.1:4096"; npm start
# terminal 3: create a trivial task (see examples/tasks.http), then poll:
#   GET /api/tasks/:id/result  → expect succeeded with the assistant reply
```

The automated suite (`npm test`) covers everything against a fake OpenCode
client; the smoke test above is the only step that needs a real model call.
