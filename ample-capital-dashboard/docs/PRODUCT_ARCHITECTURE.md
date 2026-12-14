# AMPL Capital Dashboard — Product & Architecture Note

*Status: local demo v0.1. All workflows marked "proposed" are design proposals for owner confirmation — they are **not** the firm's existing processes. No real customer data exists in this build.*

## 1. Design intent

A single internal operating system for AMPL Capital's group divisions: capture every enquiry, work it through a visible pipeline, onboard clients with a status-only checklist, keep follow-ups and support requests from slipping, and report conversion and workload — using AMPL's own published vocabulary (NBFC, Asset Management, Wealth Management, Investment Banking, Capital Advisors; Wealth's "understand → structure → track" approach) and verified brand palette/fonts (see BRAND_REFERENCE.md).

**Deliberately out of scope:** holdings, balances, transactions, PAN/Aadhaar/bank details, document storage, trade execution, client-facing advice, and any connection to the existing portfolio-login portal. Those belong to regulated external platforms (AMC/RTA/KRA), not a general CRM.

## 2. Modules (why each exists)

| Module | Exists because | Key interactions |
|---|---|---|
| **Overview** | Owner needs one glanceable truth: open enquiries, conversion, overdue work | Live KPIs, pipeline rail, 14-day enquiry trend, stage donut, due list, recent audit |
| **Leads & Enquiries** | The website form + phone are the confirmed intake paths; today they have no visible queue in this tool | Filterable/sortable pipeline (search, stage, service, owner, source); add/edit enquiry; stage moves with rules (Lost needs a reason; Converted needs an owner and creates a client) |
| **Clients** | The firm claims hundreds of families; staff need one searchable directory with goals, advisor, consent/risk-profile status | Directory + profile drawer, onboarding progress, "+ Engagement", follow-up creation |
| **Follow-ups & Tasks** | Advisory work is follow-up work (calls, meetings, reviews, sending plans) | Create/edit/complete tasks, due/overdue highlighting, filters by status, owner workload |
| **Onboarding** | New clients need a standard sequence without the CRM touching sensitive documents | Status-only checklist queue (8 steps), next-step view, consent & risk-profile flags; completion flips client to Active |
| **Services** | Only AMPL's published divisions may be tracked; prevents invented products | Per-service engagement/interest counts, leads-by-service chart, group-structure/registrations panel (as published) |
| **Support** | Clients already need portal/statement/nomination guidance (portal link is prominent on the site) | Ticket log with category/channel/owner/due; staff guide, never handle credentials |
| **Reports & Exports** | Owner needs source quality, segment mix, workload fairness | Bar charts, workload table, one-click CSV exports generated in-browser, print view |
| **Team & Access** | Small team, mixed trust levels; demo must show RBAC consequences | Team list with workload, permission matrix (Admin/Advisor/Operations/Viewer) |
| **Settings & Audit** | Data control + accountability for every change in the demo | Audit trail, JSON export of demo data, Admin-only reseed |

## 3. Proposed workflow (first enquiry → retention)

1. **New Enquiry** — from website form, phone, office visit, referral, blog/social (sources list; first two confirmed on site).
2. **Contacted** — first conversation held; owner assigned.
3. **Discovery Meeting** — needs, goals, lifestyle understood ("Understanding Your Needs").
4. **Plan Shared** — a plan tailored to goals is presented ("Planning for Wealth Management").
5. **Onboarding** — checklist runs: goals documented, risk profile recorded, consent recorded, KYC/documents verified **externally**, plan shared, first review scheduled.
6. **Converted** — client profile + first service engagement created automatically ("Executing Goal Achievement").
Exits: **On Hold** (resume any earlier stage), **Lost** (reason required).
After conversion: engagements per service, recurring review follow-ups, support guidance — retention loop.

Stage-transition rules are enforced in code (`logic.js`: `canTransition`, `validateStageMove`) and unit-tested.

## 4. Roles & permissions (proposed, enforced in UI)

| Capability | Admin | Advisor | Operations | Viewer |
|---|---|---|---|---|
| Edit leads / move pipeline | ✓ | ✓ | ✓ | — |
| Convert lead → client | ✓ | ✓ | — | — |
| Edit clients & engagements | ✓ | ✓ | — | — |
| Follow-ups / support tickets | ✓ | ✓ | ✓ | — |
| Onboarding checklist | ✓ | ✓ | ✓ | — |
| Exports | ✓ | ✓ | — | ✓ |
| Settings / data reset | ✓ | — | — | — |

Use the header **"Act as"** switcher to preview each role. ⚠️ UI gating is *not* security — production requires server-side authorization (see §7).

## 5. Data model

```
User        { id, name, initials, role, title }
Lead        { id, name, city, phone, email, serviceInterest (6 services | 'general'),
              goalType, source, segment, stage (8), ownerId, createdAt, updatedAt, notes }
Client      { id, name, city, phone, email, segment, ownerId, goals[], status
              (Onboarding|Active|Archived), since, consent{status,date},
              riskProfile{status,date}, onboarding{ stepKey: {done,date} }, sourceLeadId }
Engagement  { id, clientId, serviceId (5 AMPL divisions), status, updatedAt }
Task        { id, title, type, leadId?, clientId?, ownerId, priority, status, dueDate, notes }
Ticket      { id, subject, clientId?, clientName, category, channel, ownerId,
              priority, status, dueDate, notes }
AuditEvent  { ts, actor, action, detail }
```
Relationships: Lead ──(convert)──► Client ──1:N──► Engagement/Task/Ticket; Lead ──1:N──► Task; User ──owner──► all work items.
All entities have stable human IDs (`L-1001`, `C-1001`, `T-1001`, `S-1001`, `E-1001`) from per-entity counters.

**Validation rules:** leads need name + at least one valid contact method; service interest must be a published service or "Not sure yet"; tasks need title + valid due date; Lost needs a reason; Converted needs an owner; stage moves restricted to the transition map.

## 6. Metrics definitions

- *Open enquiries* = stages excluding Converted/On Hold/Lost. *Conversion rate* = Converted ÷ (Converted + Lost). *Overdue* = open item with dueDate < today. *Onboarding %* = completed steps ÷ 8. All computed live by `computeOverview()` — no stored aggregates to drift.

## 7. Architecture

- **Stack:** zero-dependency Node (≥20) server (`server.js`: static SPA + JSON API, stdlib only; `server/store.js` persistent JSON store with versioned saves; `server/fileparse.js` CSV/JSON/XLSX parser) + vanilla ES-module SPA in `public/`. No build step, no npm installs. Browser falls back to localStorage only if the API is unreachable. Production target (Postgres, real auth) in `PRODUCTION_PLAN.md`.
- **Separation:** `logic.js` (pure, tested business rules) ← `seed.js` / `store.js` (localStorage demo persistence) ← `views.js` (screens) ← `app.js` (shell, routing, search, role switch). Charts are hand-rolled SVG (`charts.js`).
- **Tests:** `node --test` (22 tests) cover taxonomy, validation, transitions, permissions, filtering, conversion, metrics, CSV escaping + formula-injection guard, calendar-date overdue semantics, store normalisation/integrity, and HTTP serving (incl. traversal/dotfile refusal and sibling-prefix path containment).
- **Operational readiness:** see `OPERATIONAL_GAPS.md` (workflow support matrix G/D/A and phased production plan) and `OWNER_CONFIRMATION_REGISTER.md` (OC-01…OC-26). The prototype remains a single-browser demo: role switching is illustrative, not access control.

## 8. Security: demo gaps & production requirements

Current build is a **local demo only**: no authentication, no server-side authorization, data in browser localStorage, loopback bind. It must not be exposed on a network or populated with real personal data.
Before any production use, require: real identity provider + server-side RBAC; encrypted database with backups; audit log tamper-evidence; consent & retention/erasure workflows (DPDP); data-minimisation review (no PAN/Aadhaar/bank/document fields anywhere); SSO into (or deep-linking to) the AMPL Wealth app / entity systems rather than duplicating them; penetration test; and legal review of regulated-activity boundaries (NBFC lending, PMS/AIF/IA, RERA).

## 9. Assumptions & open questions for the owner

1. Pipeline stage names and checklist steps are proposals — confirm/replace with the firm's real process and SLAs.
2. Confirm ARN/EUIN and display obligations; add a compliance register only with verified values.
3. Confirm whether tax/estate planning (FAQ mentions) are live services; add only if confirmed.
4. Confirm real team, roles, and assigning rules; replace demo users.
5. Choose the production data store and how enquiry intake (website form) will feed it — with consent captured at source.
6. Decide integration points (portal deep links, calendar, email/WhatsApp) — none exist in this demo by design.
7. Fix public-site inconsistencies (families count 251+ vs 310+, 15 vs 16 years, 404 sitemap, templated IRA/401(k) FAQ) so the dashboard and website tell the same story.
