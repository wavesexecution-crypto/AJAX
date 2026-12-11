# AJAX security model

## Principles

1. **Fail closed.** Missing tokens, non-loopback binds, and insecure-dev mode
   are rejected at startup unless explicitly opted into.
2. **Loopback by default.** AJAX binds `127.0.0.1`. Public reachability is a
   deliberate operator decision layered *in front* of AJAX (HTTPS tunnel /
   reverse proxy), never AJAX binding `0.0.0.0` by default.
3. **No shell in AJAX.** There is no endpoint that executes shell commands.
   Shells run only inside OpenCode sessions, governed by OpenCode's own
   permission ruleset for that project/agent.
4. **Least privilege roles.** Tokens map to exactly one role; every route and
   MCP tool declares its minimum role.
5. **Secrets never persist or log.** Tokens are SHA-256 hashed for comparison
   (timing-safe), stored nowhere by AJAX (the task store keeps only
   `createdBy {role, keyId-fingerprint}`), and audit entries redact
   token/prompt/content fields to `{length, sha256_16}` digests.

## Roles

| Capability | viewer | operator | admin |
|---|:---:|:---:|:---:|
| Health detail, tasks/results/events read | ✓ | ✓ | ✓ |
| Sessions list/get/messages, files list/read | ✓ | ✓ | ✓ |
| Create task, follow-up instruction, retry, cancel, interrupt | | ✓ | ✓ |
| Desktop screenshot (`ajax_screenshot_desktop` MCP tool, explicit request only) | | ✓ | ✓ |
| Direct session create/prompt/interrupt | | ✓ | ✓ |
| Delete task/session, audit log, config summary | | | ✓ |

Auth headers: `Authorization: Bearer <token>` or `X-API-Key: <token>`.
SSE endpoints additionally accept a short-lived `?ticket=` obtained from
`POST /api/sse-ticket` (EventSource cannot set headers; API tokens themselves
must never be placed in URLs)
— prefer headers; URL tokens may appear in proxy/browser logs.

Tokens come from `.env.local` / environment (`AJAX_ADMIN_TOKEN`,
`AJAX_OPERATOR_TOKEN`, `AJAX_VIEWER_TOKEN`; ≥16 chars). Generate with
`npm run init`. Rotation = change the env value + restart. There is no
token-reset endpoint by design.

`AJAX_ALLOW_INSECURE_DEV=1` (loopback only) runs with no tokens and a
synthetic admin actor — for local debugging only; it logs a startup warning.

## What the operator token can do (understand before sharing it)

An operator (e.g. the ChatGPT-facing token) can create tasks that cause
OpenCode — with its configured model, MCPs and permission policy — to read
and modify files in the task workspace, and to run tools OpenCode allows.
AJAX adds workspace/root allowlists on top, but **OpenCode's own permission
configuration is the real execution boundary**. Review it per project
(`opencode.json` permissions) before giving any remote client an operator
token. Use a viewer token for read-only integrations.

## File access rules

- Roots: `AJAX_FILE_ROOTS` ∪ task workspace; if both empty, AJAX's own tree.
- Absolute or root-relative paths; resolved then **realpath-checked**
  (symlink escapes denied), case-insensitively on Windows.
- Denied by basename pattern regardless of location: `.env*`, `*.pem`,
  `*.key`, `*.p12`, `*.pfx`, `*.kdbx`, `id_rsa*`/`id_dsa*`/`id_ecdsa*`/
  `id_ed25519*`, anything containing `credential` or `secret`.
- Reads capped at `AJAX_MAX_FILE_BYTES` (default 1 MiB, 413 beyond);
  listings capped at 500 entries. Every read and every denial is audited.
- AJAX's own runtime state is never served, even when a permitted root
  contains it: the configured data directory (`AJAX_DATA_DIR`, which holds
  `tasks.json`/`audit.jsonl`), `<project>/data`, and `<project>/.git` are
  always denied and hidden from listings.
- Workspaces: if `AJAX_WORKSPACE_ROOTS` is set, task workspaces must be
  inside it (403 otherwise) and must exist as directories. If unset, any
  existing absolute directory is accepted — appropriate for a personal
  loopback tool, too broad for shared/remote deployments: set the allowlist.

## Desktop screenshot rules

- MCP-only (`ajax_screenshot_desktop`, operator+): there is **no REST/HTTP
  screenshot endpoint**, and the dashboard cookie is never honored for it
  (MCP never accepts cookies).
- Capture-on-explicit-call only: no timer, loop, recording, or background
  capture exists in the code path. The tool description instructs clients
  to call it only when the user explicitly asks for a screenshot.
- Reuses Awayeyes' own capture (`agent/screen.py`: mss, Pillow fallback)
  via its venv Python; if Awayeyes/Python is missing, capture is disabled
  (`AJAX_SCREENSHOT_ENABLED=0`), or the process runs in a non-interactive
  session where GDI capture fails, the tool fails closed with a tool error.
- Images live in memory only: returned as an MCP `image` content block,
  never written to disk, never included in text/`structuredContent`, task
  state, or audit entries (audit records format/dimensions/size only).
  Decoded size is capped (`AJAX_SCREENSHOT_MAX_BYTES`, default 6 MiB) so
  responses stay within tunnel envelope limits; capture output is
  magic-byte/size-validated before it is returned.

## Request validation

Unknown JSON fields are rejected; string/int/path limits are enforced
(title ≤200, instruction ≤20 000 chars, body ≤256 KiB, metadata ≤8 KiB
serialized, timeout ≤2 h, attempts ≤10, list `limit` ≤200). Malformed JSON
is a 400, never a 500.

## Audit log

`data/audit.jsonl`, append-only JSONL: timestamp, actor (role + key
fingerprint, never the token), action, target, outcome (`ok` / `denied` /
`error` / `deduplicated`), source IP, and redacted detail. Covers auth
denials, task/session mutations, file reads/denials, and MCP tool calls.
Read via `GET /api/audit` (admin) or the file itself. Back it up with
`data/tasks.json`.

## Remote exposure checklist

See [`CHATGPT_MCP.md`](CHATGPT_MCP.md#security-checklist-before-exposing-mcp).
In short: HTTPS tunnel/proxy in front, AJAX on loopback behind it, dedicated
operator token for the remote client, workspace/file root allowlists set,
audit reviewed. AJAX sets `Cache-Control: no-store`, `X-Content-Type-Options:
nosniff`, and a restrictive CSP on the dashboard; it does not implement its
own TLS, rate limiting, or WAF — put those in your proxy if you need them.
