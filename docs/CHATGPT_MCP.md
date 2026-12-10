# Connecting ChatGPT to AJAX (remote MCP boundary)

## The hard fact first

**ChatGPT cannot reach `http://127.0.0.1:8787` on your machine.** ChatGPT
connectors/MCP servers must be reachable at a public **HTTPS** URL. AJAX is
designed around that boundary:

```
ChatGPT                      Internet / tunnel            Your machine
  │                              │                              │
  │  HTTPS MCP (JSON-RPC)        │                              │
  ├─────────────────────────────►│  HTTPS tunnel / reverse   ───┼──► AJAX POST /mcp
  │  Bearer token (operator)     │  proxy (YOU operate this)    │    (auth, roles, audit)
  │                              │                              │
  │  ajax_create_task ──────────►│──────────────────────────────►│──► OpenCode session
  │  ◄──────── ajax_get_result ──│◄──────────────────────────────│◄── execution result
```

AJAX itself only serves plain HTTP MCP on a (loopback-by-default) port. The
TLS termination and public reachability are provided by infrastructure you
choose — AJAX never pretends otherwise and never exposes itself directly.

> **Status:** ChatGPT is **not** connected yet. The local side below is
> verified (backend, HTTP MCP endpoint, OpenCode `ajax` stdio registration);
> the remaining operator steps are in "Exact remaining steps" at the end of
> this document. Remote auth is the `Authorization: Bearer …` header over
> HTTPS — the API token is never placed in a URL (in particular, browser/
> dashboard SSE uses short-lived `?ticket=` values, not tokens).

## Step 1 — Run AJAX locally

```powershell
cd D:\AJAX
npm run init     # once: writes .env.local with tokens
npm start        # http://127.0.0.1:8787/mcp
```

## Step 2 — Expose it over HTTPS (pick one, operator-run)

| Option | Notes |
|---|---|
| **Cloudflare Tunnel** (`cloudflared tunnel --url http://127.0.0.1:8787`) | No open ports; gives an `https://…trycloudflare.com` (quick) or your named-tunnel domain. Quick tunnels change URL per run — fine for testing. |
| **Tailscale Funnel** (`tailscale funnel 8787`) | Public HTTPS on your tailnet hostname. |
| **HTTPS reverse proxy** (Caddy/nginx/Traefik on a VPS or LAN host) | Most control; add rate limiting + your own access policy in front. |

Whichever you pick, the public URL path must forward to AJAX's `/mcp`
(e.g. `https://ajax.example.com/mcp` → `http://127.0.0.1:8787/mcp`).

## Step 3 — Allow remote binding only if needed

If the tunnel/proxy runs on the same machine and forwards to loopback, AJAX
can stay bound to `127.0.0.1` — **recommended**. Only if AJAX must bind a
non-loopback interface:

```dotenv
AJAX_HOST=0.0.0.0
AJAX_ALLOW_REMOTE=1
```

AJAX refuses non-loopback binds without that flag, and refuses insecure-dev
mode off loopback. See [`SECURITY.md`](SECURITY.md) before doing this.

## Step 4 — Register it in ChatGPT

In ChatGPT (developer mode / connectors settings), add a custom MCP server /
connector:

- **URL:** `https://your-host/mcp`
- **Authentication:** bearer/API-key header: `Authorization: Bearer <OPERATOR_TOKEN>`
  (use the **operator** role token — ChatGPT needs to create tasks and send
  instructions. Use a **viewer** token instead if you want a read-only
  ChatGPT integration: it can list/get results and files, but `ajax_create_task`
  and `ajax_send_instruction` will be denied.)

Then ask ChatGPT to call `ajax_health` to verify the connection.

## The ChatGPT ↔ OpenCode loop (how to prompt it)

Give ChatGPT a system/standing instruction like:

> You are the planner. Use AJAX tools to drive work in OpenCode.
> 1. `ajax_create_task` with a precise instruction and the workspace path.
> 2. Poll `ajax_list_events` / `ajax_get_result` until the task is terminal.
> 3. Evaluate the result (also read files with `ajax_read_file` when needed).
> 4. If more work is needed, `ajax_send_instruction` on the same task
>    (same OpenCode session — context is preserved).
> 5. Stop when the objective is met and summarize diffs/results for me.

Notes for the planner:

- Results arrive as assistant text + a tool-execution summary
  (`result.tools`). Ask OpenCode in the instruction to end with a concise
  summary of what changed — that text is what you will evaluate.
- Long tasks: poll `ajax_list_events` with `afterSeq` instead of sleeping.
- `ajax_create_task` accepts `idempotencyKey` — reuse it when retrying a
  submission you are unsure landed.
- File reads are limited to the task workspace / configured roots and deny
  credential-like files by design; `ajax_list_files` shows what is permitted.

## Local MCP hosts (no tunnel needed)

For OpenCode itself or other local MCP clients, use the stdio front-end —
it forwards to the same `/mcp` handler over loopback:

```powershell
# env for the MCP client process:
AJAX_BASE_URL=http://127.0.0.1:8787
AJAX_API_TOKEN=<operator token>
node D:\AJAX\src\mcp-stdio.js     # binary name: ajax-mcp
```

Registering with OpenCode: prefer its CLI (`opencode mcp add …`, see
`opencode mcp --help` on your version) over hand-editing config, and supply
the command/env above. (Illustrative V2-style snippet in
`examples/opencode-mcp-snippet.json` — verify field names against your
OpenCode version's docs/schema before relying on it.)

## Exact remaining steps to connect ChatGPT

1. Run `AJAX` in PowerShell (backend + dedicated OpenCode server online,
   loopback only) and confirm the 5-line status block.
2. Expose loopback AJAX over HTTPS with your tunnel/reverse proxy, e.g.
   `cloudflared tunnel --url http://127.0.0.1:<AJAX_PORT>` (port from
   `.env.local` — the launcher may have moved it if 8787 was busy), forwarding
   `/mcp` to AJAX. AJAX itself stays bound to loopback.
3. In ChatGPT developer-mode connector settings, add an MCP server:
   URL `https://<your-host>/mcp`, authentication header
   `Authorization: Bearer <AJAX_OPERATOR_TOKEN>` (dedicated token; viewer
   token for read-only).
4. Ask ChatGPT to call `ajax_get_system_status` (or `ajax_health`) and
   confirm it reports the bridge/OpenCode reachable — only then is ChatGPT
   actually connected. Nothing in steps 1–3 has been done from AJAX's side;
   no tunnel is running by default.

## Security checklist before exposing `/mcp`

- [ ] Use a dedicated **operator** token for ChatGPT (rotate it independently
      of your dashboard/admin tokens; never reuse a personal token).
- [ ] HTTPS only in front of AJAX; keep AJAX bound to loopback behind the proxy.
- [ ] Restrict `AJAX_WORKSPACE_ROOTS` to the project directories ChatGPT may
      target, and `AJAX_FILE_ROOTS` to what it may read.
- [ ] Remember: whoever holds the operator token can create tasks that make
      OpenCode edit/run things in those workspaces, subject to OpenCode's
      own permission config. Treat the token like a deploy key.
- [ ] Review `data/audit.jsonl` (`GET /api/audit`, admin) periodically.
- [ ] Rotate tokens by generating new ones in `.env.local` and restarting AJAX.
