# Connecting ChatGPT to AJAX (Secure MCP Tunnel)

## The hard fact first

**ChatGPT cannot reach `http://127.0.0.1:<port>` on your machine, and you must
not expose it directly.** The supported path for a private, localhost MCP
server is OpenAI's **Secure MCP Tunnel**: a `tunnel-client` process on this
machine opens an *outbound-only* HTTPS connection to OpenAI, long-polls for
MCP work, forwards each request to AJAX over loopback, and posts responses
back. Nothing listens publicly; the REST API, dashboard, file endpoints and
OpenCode server are never forwarded — only the single `/mcp` endpoint binding
below exists.

```
ChatGPT (workspace)        OpenAI Secure MCP Tunnel         This machine
  │                              │                                   │
  │  @AJAX tool call             │  outbound polling (tunnel-client) │
  ├─────────────────────────────►│◄──────────────────────────────────┤ tunnel-client run
  │                              │  forwards JSON-RPC over loopback  │
  │                              ├──────────────────────────────────►│ AJAX POST /mcp (127.0.0.1:<port>)
  │                              │◄──────────────────────────────────┤   + Authorization: Bearer <AJAX_OPERATOR_TOKEN>
  │  result                      │                                   │     injected by tunnel-client
  │◄─────────────────────────────┤                                   │
```

> **Status:** ChatGPT is **not** connected yet and no tunnel is running.
> The local side is verified (backend, stateless Streamable-HTTP `/mcp`,
> protocol-version negotiation, tool annotations, auth/role enforcement).
> Remaining steps below require your OpenAI Platform/ChatGPT accounts.
> **Secure MCP Tunnel is for private use/testing only — it does not satisfy
> public plugin submission**, which would require a stable public HTTPS
> endpoint instead.

Official references:

- Secure MCP Tunnel: <https://developers.openai.com/api/docs/guides/secure-mcp-tunnels>
- Add custom MCP server: <https://developers.openai.com/api/docs/guides/custom-mcp-server>
- tunnel-client (binary + docs): <https://github.com/openai/tunnel-client>
  (`docs/onboarding.md`, `docs/configuration.md` — start with
  `tunnel-client help quickstart` on the installed binary; it is authoritative
  for your version)

## Step 0 — Prerequisites (accounts & permissions, done by you)

1. **ChatGPT workspace** that allows custom MCP servers (developer mode;
   workspace admin settings may restrict this — ask your admin if missing).
2. **Platform organization** with tunnel permissions: create/edit requires
   Tunnels **Read + Manage**; running `tunnel-client` and selecting the tunnel
   in ChatGPT requires Tunnels **Read + Use** (org-level roles/groups;
   allow up to ~30 min for a new assignment to propagate).
3. Create the tunnel at
   <https://platform.openai.com/settings/organization/tunnels> and note its
   `tunnel_id` (`tunnel_<32 lowercase alnum>`, optionally with a 4-char
   namespace segment). **Associate the tunnel with both** your Platform
   organization **and** the target ChatGPT workspace — a tunnel associated
   only with a Platform org will not appear in ChatGPT.
4. Create a restricted **runtime API key** (Platform → API keys) for
   `tunnel-client` with Tunnels Read + Use. This is `CONTROL_PLANE_API_KEY`.
   (A separate admin key exists only for `tunnel-client admin tunnels …`
   management — never use it for the long-lived daemon.)
5. Download `tunnel-client` for Windows from the Platform tunnels page or the
   latest GitHub release. Use the **full** build
   (`tunnel-client-v<version>-windows-amd64.zip` — not `…-runtime-…`, which
   lacks onboarding/profile/doctor/admin commands), verify its SHA256 against
   the release's `SHA256SUMS.txt`, and put `tunnel-client.exe` on your `PATH`
   (or call it by full path). Verify: `tunnel-client help quickstart`.

   *Installed on this machine (verified):* full v0.0.22 Windows AMD64 build in
   `D:\AJAX\tunnel-client\` (`downloads\` + `extracted\tunnel-client.exe`,
   version `0.0.22+a6b1820911559da47f763c0b5e3651eb63702288`); SHA256 matched
   both the GitHub API digest and `SHA256SUMS.txt`. The `ajax-local` profile
   was created with `init --sample sample_mcp_remote_no_auth` in both
   `~/.config/tunnel-client/` locations this environment resolves
   (`C:\Users\hp\.config\…` for normal terminals and the session `HOME` copy),
   pointed at `http://127.0.0.1:8788/mcp` with static-header + discovery-header
   injection and `oauth_discovery: disabled`. `doctor` passes all local
   checks; with no `CONTROL_PLANE_API_KEY` set it correctly fails only that
   credential check — a dummy key also passes `doctor`, which validates
   format/presence only and must not be read as authentication.

## Step 1 — Run AJAX locally

```powershell
AJAX   # any PowerShell terminal: backend + OpenCode online, loopback only
```

Confirm the 5-line status block, and note the actual port: if 8787 was busy,
the launcher picked another port and persisted it as `AJAX_PORT` in
`D:\AJAX\.env.local`. The commands below read it from there. AJAX stays bound
to `127.0.0.1` — do **not** set `AJAX_ALLOW_REMOTE=1` for tunnel use.

## Step 2 — Configure tunnel-client for AJAX's `/mcp` (HTTP profile)

Enter secrets locally only (terminal env vars / files below) — never into
chat, logs, or checked-in config:

```powershell
$env:CONTROL_PLANE_API_KEY = "<runtime API key from Step 0>"
$env:CONTROL_PLANE_TUNNEL_ID = "tunnel_<...>"   # from Step 0

# Load the local AJAX operator credential into env WITHOUT printing it.
# tunnel-client will inject it as a static Authorization header on the
# loopback hop only (mcp.extra_headers), preserving AJAX authentication.
$ajaxPort = 8787
foreach ($line in Get-Content D:\AJAX\.env.local) {
  if ($line -match '^AJAX_PORT=(\d+)') { $ajaxPort = $Matches[1] }
  if ($line -match '^AJAX_OPERATOR_TOKEN=(.+)$') {
    $env:AJAX_OPERATOR_AUTHORIZATION = 'Bearer ' + $Matches[1].Trim()
  }
}
```

Create the profile `~/.config/tunnel-client/ajax-local.yaml`
(`tunnel-client init --profile ajax-local --tunnel-id $env:CONTROL_PLANE_TUNNEL_ID --mcp-server-url "http://127.0.0.1:$ajaxPort/mcp"`
creates the skeleton; then set the fields below — `tunnel-client profiles
edit ajax-local` validates on save):

```yaml
config_version: 1
control_plane:
  tunnel_id: tunnel_0123456789abcdef0123456789abcdef  # your tunnel_id from Step 0
  api_key: env:CONTROL_PLANE_API_KEY
health:
  listen_addr: 127.0.0.1:18080
mcp:
  server_urls:
    - channel: main
      url: http://127.0.0.1:8788/mcp        # actual AJAX_PORT from .env.local
  extra_headers:
    Authorization: env:AJAX_OPERATOR_AUTHORIZATION
  discovery_extra_headers:
    Authorization: env:AJAX_OPERATOR_AUTHORIZATION
  oauth_discovery: disabled                # static-credential server: skip OAuth discovery probes
```

Why these settings:

- `extra_headers` + `discovery_extra_headers`: every forwarded MCP request
  **and** tunnel-client's startup/probe requests carry
  `Authorization: Bearer <AJAX_OPERATOR_TOKEN>` to AJAX on loopback. Values
  are `env:` references — no secret in the profile file. Connector-forwarded
  headers override these if present, so use ChatGPT auth = *No authentication*
  (below) and no Authorization arrives from ChatGPT to override it.
- `oauth_discovery: disabled`: documented mode for static-credential MCP
  servers; normal MCP requests still run and AJAX's own auth errors propagate.

Validate, then run (keep this terminal process running while testing):

```powershell
tunnel-client doctor --profile ajax-local --explain
tunnel-client run --profile ajax-local
# readiness (another terminal):
Invoke-RestMethod http://127.0.0.1:18080/healthz
Invoke-RestMethod http://127.0.0.1:18080/readyz
```

Tunnel limits to be aware of: 120 s absolute deadline per MCP request
(union of queue + execution), 10 MiB serialized envelope, 600 req/min per
tunnel. AJAX tools fit comfortably: `ajax_create_task` replies immediately
(work executes asynchronously in OpenCode) and responses are small. The
one large-response tool is `ajax_screenshot_desktop`: its MCP `image`
content block (base64) counts against the 10 MiB envelope, so it defaults
to JPEG and AJAX caps decoded screenshots at 6 MiB
(`AJAX_SCREENSHOT_MAX_BYTES`) — ask for `jpeg` with `maxWidth`/`maxHeight`
caps for full-desktop captures over the tunnel rather than lossless PNG.
Only invoke it when the user explicitly asks for a screenshot.

## Step 3 — Add it in ChatGPT (exact dialog values)

Go to **ChatGPT → Plugins → ＋ → Add custom MCP server** and enter:

| Field | Value |
|---|---|
| Name | `AJAX` |
| Description | `AI-to-Developer Communication Bridge: ChatGPT plans tasks, the local OpenCode server executes them via AJAX.` |
| Connection | **Tunnel** — select the tunnel from Step 0 (or paste its `tunnel_id`) |
| Authentication | **No authentication** |

Then review the risk warning, select **I understand and want to continue**,
and **Create as a plugin**. Find it in your plugins and **Install** it.
Authentication note: “No authentication” applies at the ChatGPT↔OpenAI
boundary. The local hop is still authenticated (tunnel-client injects the
AJAX operator Bearer header, above), the tunnel endpoint is gated by your
ChatGPT workspace + tunnel permissions, and AJAX role checks still apply per
tool. Do not put any AJAX token in a URL — none is needed anywhere in this flow.

Verify the real connection (only this counts as “connected”):

1. In a new ChatGPT chat, type `@` and select **AJAX**.
2. Ask: *“Use the AJAX `ajax_get_system_status` tool and report the result.”*
   Expect `opencode.ok: true` — discovery and a tool call both traversed the tunnel.
3. Then: *“Use AJAX to create a task in `D:\AJAX\examples\demo-workspace`:
   read `hello.txt` and reply with its exact contents. Poll
   `ajax_get_result` until it finishes and show me the result.”*
   Write tools may prompt for confirmation in ChatGPT (read tools are marked
   `readOnlyHint`). Only after step 2/3 succeed observably is ChatGPT connected.

If the tunnel doesn't appear in the dialog: check workspace association
(Step 0.3), your Tunnels **Use** permission, and that `tunnel-client run` is
still healthy (`/readyz`); re-run `tunnel-client doctor --profile ajax-local
--explain`. Troubleshooting: <https://developers.openai.com/api/docs/guides/secure-mcp-tunnels#troubleshooting>.

## The ChatGPT ↔ OpenCode loop (how to prompt it)

> You are the planner. Use the AJAX plugin's tools to drive work in OpenCode.
> 1. `ajax_create_task` with a precise instruction and the workspace path.
> 2. Poll `ajax_list_events` / `ajax_get_result` until the task is terminal.
> 3. Evaluate the result (also read files with `ajax_read_file` when needed).
> 4. If more work is needed, `ajax_send_instruction` on the same task
>    (same OpenCode session — context is preserved).
> 5. Stop when the objective is met and summarize diffs/results for me.

- Results arrive as assistant text + a tool-execution summary (`result.tools`).
  Ask OpenCode in the instruction to end with a concise summary of what changed.
- Long tasks: poll `ajax_list_events` with `afterSeq` instead of sleeping.
- `ajax_create_task` accepts `idempotencyKey` — reuse it when retrying a
  submission you are unsure landed.
- File reads are limited to the task workspace / configured roots and deny
  credential-like files by design; `ajax_list_files` shows what is permitted.

## Local MCP hosts (no tunnel needed)

OpenCode already has AJAX registered globally (`opencode mcp list` → `ajax`)
via the stdio front-end, which forwards to the same `/mcp` handler over
loopback and auto-starts the backend on first use if needed. No tunnel
configuration affects that path.

## Security checklist before running the tunnel

- [ ] AJAX bound to loopback (`AJAX_HOST=127.0.0.1`, `AJAX_ALLOW_REMOTE` unset);
      only `/mcp` is bound into the tunnel profile — never `/api/*`, dashboard,
      files, or the OpenCode port.
- [ ] Runtime API key for `tunnel-client` is restricted (Tunnels Read + Use
      only) and kept in env/secret storage — never the admin key.
- [ ] The injected credential is the AJAX **operator** token (dedicated values
      in `.env.local`); a viewer token limits ChatGPT to read-only tools.
      Treat it like a deploy key and rotate it by editing `.env.local` + `AJAX` restart.
- [ ] Restrict `AJAX_WORKSPACE_ROOTS` to directories ChatGPT may target and
      `AJAX_FILE_ROOTS` to what it may read.
- [ ] Remember: an operator token can make OpenCode edit/run things in those
      workspaces, subject to OpenCode's own permission config and ChatGPT's
      write-confirmation prompts. Review `data/audit.jsonl` periodically.
- [ ] Stop the tunnel with Ctrl+C in its terminal when not testing; nothing
      is exposed while it (or AJAX) is stopped.
