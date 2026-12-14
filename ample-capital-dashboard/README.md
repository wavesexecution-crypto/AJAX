# AMPL Capital — Business Operations Dashboard (Local Demo)

A working internal operating dashboard for **AMPL Capital** (Mumbai · London), designed from research of the live website https://amplcapital.com.
Current build: **local-development architecture** — persistent server-side store (data/store.json), Import Centre for company CSV/XLSX/JSON, configuration, unified search. Seeded data is fictional; no connection to amplcapital.com, the AMPL Wealth app, or any lending/portfolio system. Production blockers: docs/PRODUCTION_PLAN.md.

## Run it

Requirements: **Node.js ≥ 20**. No `npm install` needed (zero dependencies).

```powershell
cd D:\AJAX\ample-capital-dashboard
npm start
# → AMPL Capital Dashboard (local demo) → http://127.0.0.1:4317/
```

Open http://127.0.0.1:4317/ in a browser. Optional settings: copy `.env.example` values into your environment (`PORT`, `HOST`) before starting.

Run the tests:

```powershell
npm test
# 22 tests: business logic (validation, pipeline rules, permissions, metrics,
# CSV export + formula-injection guard, data integrity) + HTTP smoke tests
```

## Try the flows

1. **Overview** — live KPIs, pipeline rail (understand · structure · track), trend + stage charts, due follow-ups.
2. **Leads & Enquiries** — search/filter/sort the pipeline; click a row to open it; try moving an enquiry to **Lost** without a reason (blocked), then with one. Move **Rohan Banerjee** to **Converted** to see a client profile created.
3. **Clients** — open Poonam Gupta and complete checklist steps; watch progress and status change. Consent/risk-profile flags update automatically.
4. **Follow-ups** — create a task, mark one done. **Support** — log a ticket, change its status.
5. **Reports & Exports** — download the CSVs; they are generated from the on-screen data.
6. **Act as** (header) — switch to **Kavita Rao (Viewer)** to see read-only gating everywhere; switch back to Admin to edit.
7. **Import Centre** — upload a CSV/XLSX/JSON (try the sample), preview validation + duplicates, commit, then roll the batch back from history.
8. **Global Search** — search all record types incl. imports; bulk-assign/tag; saved views.
9. **Configuration** (Admin) — custom fields, vocabularies, workflow templates, retention, backup/restore.
10. **Settings & Audit** — every action is recorded server-side; integrity check; Admin reseed.
11. **Ask Anna** (bottom-right toggle) — shared-brain text assistant (desktop popup; mobile full-screen modal): search, pipeline/overdue summaries, and confirmed task creation against the same server brain that powers the standalone `anna-voice-agent` via the bridge in `docs/ANNA_INTEGRATION.md`.

Demo data persists in your browser's `localStorage`. Use *Settings → Reset demo data* to reseed. All names/emails (`@example.com`) and masked phone numbers are fictional.

## What's inside

```
ample-capital-dashboard/
  server.js               Zero-dependency Node server: static SPA + JSON API (loopback)
  server/store.js         Persistent JSON store (data/store.json, versioned, atomic)
  server/fileparse.js     CSV/JSON/XLSX upload parser (stdlib zlib)
  public/
    index.html            App shell (official logo + exact published address in sidebar)
    assets/               Official logo assets from amplcapital.com (white wordmark, gold wordmark, green favicon)
    css/styles.css        Brand system: teal #028D82 / deep teal #006969 / gold #F3CC00,
                          Montserrat + system body (the site's verified palette & fonts)
    js/logic.js           Pure business rules (taxonomy, validation, pipeline,
                          permissions, metrics, CSV) — unit-tested
    js/seed.js            Fictional demo dataset (relative dates, always fresh)
    js/store.js           API client (server state, optimistic versioning) + localStorage fallback
    js/importLogic.js      Import mapping/validation/dedupe (shared client+server, pure)
    js/charts.js          Hand-rolled SVG charts (bars, donut, trend)
    js/ui.js              Modals, drawers, toasts, badges
    js/views.js           All screens incl. Import Centre, Global Search, Configuration + drawers/forms
    js/app.js             Routing, sidebar, global search, role switcher
  test/                   node:test suites (logic, server, file parser, import logic, API) — 40 tests
  docs/
    BUSINESS_RESEARCH.md      AMPL Capital dossier (sources + confidence labels)
    PRODUCT_ARCHITECTURE.md   Modules, workflow, roles, data model, security, assumptions
    OPERATIONAL_GAPS.md       Readiness gap analysis: workflow support matrix + phased production plan
    OWNER_CONFIRMATION_REGISTER.md  OC-01…OC-31 decisions required from the owner before production
    PRODUCTION_PLAN.md          Phased production architecture & exit gates
    COMPANY_ONBOARDING_CHECKLIST.md  Exactly what AMPL must supply to onboard real data
    ANNA_INTEGRATION.md       Shared Anna brain architecture (dashboard panel + voice agent bridge)
    DESIGN_REFERENCE_SEAI.md  SEAI (D:\CIWBAIAU\blue-landing) design patterns → AMPL translation (screenshots/)
    BRAND_REFERENCE.md        Official AMPL Capital tokens, logo assets & exact addresses (from amplcapital.com)
```

## Ground rules of this build

- Only the **divisions published on amplcapital.com** are tracked (NBFC, Asset Management, Wealth Management, Investment Banking, AMPL Capital Advisors). Regulated execution (lending decisions, PMS/AIF holdings, transactions) stays in each entity’s systems — the dashboard holds no holdings, balances, transactions, PAN/Aadhaar, bank details, or documents, by design.
- Workflows, segments, roles, and the onboarding checklist are **proposals** awaiting owner confirmation — see `docs/PRODUCT_ARCHITECTURE.md` §9 and the dossier's unknowns list.
- **Not production-ready and not approved for regulated activity.** Auth is scaffolding (optional `AMPL_ADMIN_TOKEN`; unset = reported open-local-dev mode — never expose beyond loopback). Production requirements: `docs/PRODUCTION_PLAN.md`.

## Verified vs unknown (one line)

Company, services, registrations, addresses, and contact paths are **confirmed** from amplcapital.com; fees, lending criteria, internal processes, and registration currency are **unknown** and must be confirmed by the owner before production use (see COMPANY_ONBOARDING_CHECKLIST.md).
