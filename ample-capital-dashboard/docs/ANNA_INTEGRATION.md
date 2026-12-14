# Anna × AMPL Capital OS — Integration Architecture

*One brain, two surfaces. The dashboard's **Ask Anna** panel and the standalone **anna-voice-agent** (`D:\anna-voice-agent`) now share a single assistant brain served by this dashboard's API. Verified live 11 Dec 2026: Anna's session minted with `"brain":"ampl-os"` while her voice/model stayed unchanged, and AMPL OS recorded the bridge fetch in its audit trail.*

## How Anna worked before (inspected, preserved)
- **Stack:** Next.js app; voice via **Google Gemini Live** (`gemini-3.8-live`), browser↔Google websocket with PCM 16 kHz in / 24 kHz out, en-IN. Voice refined 2026-12-11: primary **Aoede** (measured: F0 187 Hz clearly feminine, lowest jitter 0.0324, highest clarity 0.879, composed 11.5 dB dynamics), fallback Sulafat — pipeline/turn-taking unchanged; previous primary Gacrux retained as measured alternative in `live-config.ts`.
- **Sessions:** `POST /api/anna/session` mints a single-use ephemeral token server-side (`GEMINI_API_KEY` in the Anna project's `.env.local`, never sent to the browser) with `liveConnectConstraints` locking model + voice + system instruction.
- **Brain (before):** CI sales prompt (`lib/anna/prompt.ts` + `company.ts` CI_PROFILE, all commercial facts null) + SEAI Brain vault core context + optional SQLite lead briefing. No tool-calling.

## The shared brain (`server/assistant.js` in this project)
Single source of truth: system instruction, AMPL company context, tool catalog (`search_records`, `get_overview`, `list_overdue_tasks`, `create_task`), permission rules, and a live context snapshot — all computed from the same store the dashboard uses.
- `GET /api/assistant/prompt` — serves prompt + snapshot + tools (used by Anna's bridge; audit-logged as `assistant.prompt.fetch`, without bumping state version).
- `POST /api/assistant/chat` — dashboard Ask Anna: deterministic intent router executes read tools directly; writes (`create_task`) are **propose → explicit confirm → execute**, re-validated server-side against the actor's role, then audited. Rate-limited (30/min/actor). Optional LLM drafting when `GEMINI_API_KEY` is set on this server (model via `AMPL_ASSISTANT_MODEL`, disable with `AMPL_ASSISTANT_LLM=off`); without a key the labelled **demo-router** answers from tools. The LLM never touches data directly.

## Anna-side changes (`D:\anna-voice-agent`, reversible)
- `lib/anna/company.ts` — added `AMPL_PROFILE` (verified AMPL facts only; pricing/fees/etc. remain null → Anna must refuse to quote them).
- `lib/anna/ampl-prompt.ts` — AMPL voice instruction (same Anna persona/turn-taking principles, AMPL job and hard limits: no voice-executed actions, no invented facts, no sensitive data).
- `lib/anna/ampl-bridge.ts` — server-side client for `GET /api/assistant/prompt` and `/api/search`.
- `app/api/anna/session/route.ts` — when `AMPL_OS_BRAIN_URL` is set, the locked system instruction becomes AMPL persona + shared brain block + live snapshot; SEAI vault core and lead briefings are **not** injected. Fetch failure fails soft to the original CI brain for that session.
- `app/api/anna/knowledge/route.ts` — AMPL mode searches AMPL OS instead of the SEAI vault (fails closed to empty text).
- `.env.example` documents `AMPL_OS_BRAIN_URL`, `AMPL_OS_TOKEN`, `AMPL_OS_ACTOR`. **Rollback = unset `AMPL_OS_BRAIN_URL` and restart Anna.**
- Voice identity, model, turn-taking config, audio pipeline: untouched. Typecheck clean.

## Dashboard UI ("Ask Anna")
Persistent unobtrusive toggle opening a compact panel: **text chat only** (all voice controls, recognition, and playback were removed from the dashboard experience 2026-12-11; the standalone voice agent is unaffected). Desktop: anchored popover with the dashboard fully usable behind it (no scrim, no inert, no scroll lock). Mobile (≤700px): true full-screen modal sheet — scrim, inert background, body scroll locked, focus contained, backdrop/Esc/✕ close with focus restored to the toggle. Copy throughout is in a composed executive-assistant register (formal, concise, no filler); proposed actions carry Confirm/Dismiss controls. Conversation is session-only; tool executions and denials are audit-logged server-side. Sidebar drawer and Anna remain mutually exclusive (opening either closes the other).

## Security boundaries
- Secrets server-side only (`GEMINI_API_KEY` on Anna; `AMPL_ADMIN_TOKEN`/`GEMINI_API_KEY` here). Browser receives only Gemini's short-lived ephemeral token (Anna) or chat replies (dashboard).
- Permissions: chat tools check the actor's dashboard role server-side on every turn and again at confirm time; Viewer cannot create. Restricted custom fields are masked/excluded in search results.
- Voice in AMPL mode cannot execute actions (no Live functionDeclarations wired — documented Phase 2); writes happen only via confirmed dashboard chat turns.
- Demo mode is labelled in the panel ("demo brain (deterministic tools)") whenever no LLM key drafts replies. No real client data: AMPL OS holds fictional demo records until owner-approved onboarding (see COMPANY_ONBOARDING_CHECKLIST.md).

## Verification performed
Dashboard: 47 tests (assistant router, rate limiter, propose→confirm execution + audit, Viewer denial incl. forged confirm, prompt endpoint). Anna: `tsc --noEmit` clean; live bridge test — `POST /api/anna/session` → 200 `{brain:"ampl-os", model:"gemini-3.8-live", voice:"Aoede", token issued}` (CI rollback mode likewise `voice:"Aoede"`, `brain:"ci-seai"`) and AMPL OS audit contains `assistant.prompt.fetch`. Limitation: fresh TTS/transcription probes return 403 (free-tier project restriction on `generateContent`) on the current key — Aoede's evidence is the existing measured sample pack + Live-probe acceptance + minted sessions; human listening still recommended. Browser: Ask Anna search + create-task confirm flow works (task T-1013 created); desktop/mobile screenshots in `docs/screenshots/ampl-anna-*.png`.
