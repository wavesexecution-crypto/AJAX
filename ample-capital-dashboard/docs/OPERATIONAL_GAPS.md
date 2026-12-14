# Operational-Readiness Gap Analysis — Ample Capital Dashboard

*Purpose: separate what is **verified**, what is **assumed**, and what **requires owner confirmation**; state honestly which workflows the current prototype genuinely supports versus demo-only behaviour; and define a phased path to a real multi-user production system. Companion: `BUSINESS_RESEARCH.md` (evidence), `OWNER_CONFIRMATION_REGISTER.md` (decisions needed). Nothing here claims regulatory compliance.*

**Support levels used below:** **G** = genuinely implemented and unit-tested logic that works on the demo dataset · **D** = demo-only (works for one browser with fictional data; not operationally valid) · **A** = absent.

## 1. Verified facts vs assumptions vs confirmations

**Verified on amplcapital.com** (see dossier; an earlier version mistakenly used the unrelated amplecapital.in and has been discarded): AMPL Capital Limited (formerly Credent Global Finance Ltd.), BSE-listed NBFC (RBI B-13.02494) with group entities for Asset Management (PMS/AIF/IA registrations published), Wealth Management, and Capital Advisors (RERA); five published divisions (NBFC, Asset Management, Wealth Management, Investment Banking, AMPL Capital Advisors); contact-form (with Inquiry Type), phone, WhatsApp, and office intake paths; Mumbai (BKC + Andheri) and London addresses published; leadership/board pages published. **No** fee schedule, lending criteria, internal process, or dashboard-relevant SLAs were found publicly.

**Assumptions built into the prototype** (all labelled "proposed" in the UI): pipeline stage names/order; onboarding checklist steps; segment taxonomy; lead sources beyond form/phone; ticket categories; the four-role permission matrix; review/follow-up cadences. None of these is presented as the firm's actual process.

**Requiring owner confirmation:** everything in `OWNER_CONFIRMATION_REGISTER.md` (OC-01…OC-26). No production decision in §4 may proceed past its gate until its OC items are answered.

## 2. Workflow map — prototype support vs operational gap

| Workflow | Verified basis | Prototype support | Operational gap |
|---|---|---|---|
| **Enquiry/lead intake** | Website contact form, phone, email, office visits exist | **D** — manual entry into pipeline with validation; sources field | No integration with the website form (destination/admin unknown, OC-17); no consent capture at source, no acknowledgement workflow, no duplicate detection (rules undefined, OC-16) |
| **Qualification** | "Understanding Your Needs" process step published | **G/D** — stage rules, service taxonomy, owner assignment tested; stages themselves proposed | Real qualification criteria/SLAs unconfirmed (OC-07, OC-08); single-browser only |
| **Client conversion** | — (internal process, not published) | **G/D** — `leadToClient` tested: creates client + engagement, guards owner/reason rules | Conversion criteria, required fields, and approver (if any) unconfirmed (OC-09, OC-12) |
| **Onboarding** | KYC exists via external KRAs generally; firm steps unpublished | **G/D** — status-only checklist, consent/risk-profile flags, progress mechanics tested | Actual steps/documents list unconfirmed (OC-10); verification stays external **by design** — no document vault, e-sign, or portal sync (none verified; OC-18) |
| **Service delivery** | Five divisions published (NBFC lending, PMS/AIF asset management, wealth management + app, investment banking, capital advisers); delivery processes described only in marketing prose | **D** — engagement records + linked tasks only; regulated execution explicitly stays in each entity's systems | Artefact handling (loan files, portfolio reports, deal documents) has no verified home here; delivery cadences unconfirmed (OC-11). No holdings/transactions/lending module — deliberate |
| **Follow-ups** | — (internal) | **G/D** — tasks, owners, priorities, calendar-correct overdue logic, tested | No reminders/notifications (no channel verified, OC-21); cadence rules undefined (OC-11) |
| **Support** | Portal-login help is a plausible need (portal exists); categories unpublished | **D** — ticket log with proposed categories/channels | Real categories, response targets, escalation/grievance route unconfirmed (OC-13); complaints vs guidance requests must be separated before production (OC-13) |
| **Team task assignment** | Leadership/board published on site; dashboard users are not published | **G/D** — owner fields, workload counts, permission matrix concept | Real dashboard users/roles unknown (OC-14, OC-15); assignment rules/capacity undefined (OC-14); switcher lets anyone act as Admin — **not access control** (§3) |
| **Approvals** | Nothing published | **A** — none built, deliberately | Whether any approval exists (conversion, checklist sign-off, exports) is an owner/legal question (OC-12). Inventing thresholds would be fabrication |
| **Reporting** | — (internal) | **G/D** — live metrics, workload/source/segment views, CSV exports with formula-injection guard | Single-dataset only; no server-side export permissioning/audit; report definitions unconfirmed (OC-22) |
| **Finance** | NBFC lending is a verified core business line; **no** fees, pricing, lending criteria, or finance-process detail published | **A** — none built, deliberately | Lending origination/sanction/disbursement and fee/commission accounting need a verified spec and their own systems of record first (OC-23). Default boundary: dashboard records enquiry/engagement status only; loans and ledgers stay in entity systems |
| **Audit** | — (internal control expectation) | **D** — per-browser action trail in Settings | Client-side trail is tamperable and resets with the demo; production needs server-side, append-only, actor-stamped logging (§4) |

## 2b. Update — data-platform increment (implemented, local-dev)

Since this analysis was written, the following foundations were built and tested (40 tests): persistent server-side store (`data/store.json`, versioned saves with 409 conflicts), Import Centre (CSV/XLSX/JSON parse → mapping → preview validation/dedupe → commit with provenance + retained raw file → per-batch **rollback** with before-images), custom fields/vocabularies/workflow templates via Configuration, unified global search (typed entities + generic records, sensitive fields masked), bulk actions, server-side audit, backup/restore endpoints, and bearer-token auth scaffolding (`AMPL_ADMIN_TOKEN`; unset = explicitly reported open-local-dev mode). Still demo-grade: JSON file store (single process), actor header spoofable in open mode, whole-state saves (coarse concurrency), XLSX first-sheet/cached-values only, saved views browser-local. Production path: `PRODUCTION_PLAN.md`.

## 3. Cross-cutting gaps (why this is not yet an operating system)

- **Authentication/authorization — demo-only.** The "Act as" switcher exists to *demonstrate* the proposed matrix; anyone can select Admin. UI gating ≠ security. Production: real identities + server-side checks on every operation.
- **Persistence/concurrency — demo-only.** localStorage in one browser: no multi-user sync, no conflict handling, no backup. Silent save failures are now surfaced with a warning toast, and the store self-heals (normalisation, ID-collision prevention, integrity checker in Settings) — but a cleared browser still loses everything.
- **Data integrity — improved, still local.** Fixed this round: calendar-date overdue semantics, masked-phone edit blocking, CSV formula injection, ID-counter collisions, server sibling-prefix path flaw. Remaining: no duplicate-person detection, no referential enforcement beyond the checker.
- **Privacy — by-design minimisation only.** No PAN/Aadhaar/bank/document fields exist (good), but there is no retention/erasure workflow, access-request handling, or consent-record entity beyond a status flag (OC-03…OC-06).
- **Security — loopback demo.** No TLS, accounts, rate limiting, or session management; the static server refuses traversal/dotfiles. Must never be network-exposed as-is.
- **Deployment/integrations — none.** No hosting, CI, backups, or external connections. Portal/AMC/RTA/KRA boundaries are defined in §4, not implemented.

## 4. Phased plan to a real multi-user production system

**Phase 0 — Decisions & legal foundations.** Owner answers register sections A–C (identity/compliance, process definitions, real users/roles). Agree data inventory (what personal data, where it lives today), retention intent, and the "systems of record" boundary (KYC/transactions stay external). *Exit gate: signed-off register; named system owner; go/no-go recorded.*

**Phase 1 — Production foundation.** Server API + relational database; real authentication (IdP or email/password with MFA); server-side RBAC implementing the *confirmed* matrix; append-only audit log stamped server-side (actor, action, entity, before/after); optimistic-locking/version fields and soft delete; automated backups with a **tested restore** and defined retention; TLS, security headers, dependency-free or audited stack, CI running the test suite. Migrate the pure `logic.js` rules (validation, transitions, metrics) server-side unchanged where possible. *Exit gate: two concurrent users, permission-denial tests, restore drill passed.*

**Phase 2 — Core operations.** Owner-approved intake path from the website form (owner-controlled endpoint/connector with consent capture — never scraping, never credential handling); duplicate rules as defined in OC-16; confirmed pipeline/onboarding steps replacing proposed ones; assignment and reminder rules only for channels the owner approves (OC-21); support categories/SLAs if defined (OC-13). *Exit gate: pilot team runs real intake on fictional→consented data.*

**Phase 3 — Controls & reporting.** Approvals **only if** OC-12 defines them; retention/erasure/access-request workflows (OC-04/05); scheduled/confirmed reports (OC-22); server-side export authorization + export audit events; finance only per a verified OC-23 spec — recommended boundary remains an external accounting system with reference links, not a built-in ledger. *Exit gate: privacy-control tests, export-access tests.*

**Phase 4 — Pilot & go-live.** Migration plan for existing records (consent-verified, no bulk import of sensitive identifiers); training; parallel-run period; rollback criteria; incident/breach-response process; periodic access reviews and backup-restore drills as standing operations. *Exit gate: OC-24…OC-26 satisfied (hosting owner, pilot group, success criteria).*

**Production data-model deltas** (same core entities as the demo): `users` become real accounts (auth identity, role, status, last-login); every entity gains `createdBy/updatedBy/createdAt/updatedAt/version/deletedAt`; `consent_records` and `audit_log` become first-class append-only entities; file *metadata* only if a separately approved secure vault exists; `settings` for confirmed vocabularies (stages, categories) instead of code constants once the owner confirms them.

**Integration boundaries (standing rules):** portfolio portal — deep-link/manual status only, never automate or store credentials; AMC/RTA/KRA — record verification/transaction *status* received through approved channels, hold no holdings; website form — owner-administered endpoint, secrets server-side only; email/messaging — only with recorded consent and owner-approved templates; accounting — external, reference-only unless OC-23 commissions more.

## 5. What was hardened this round (safe, reversible, no owner decision needed)

Calendar-date overdue/days-until semantics · unchanged-masked-phone edit allowance · phone dash tolerance · CSV spreadsheet formula-injection guard · store normalisation (missing collections, ID-counter collision prevention) · read-only integrity checker surfaced in Settings · visible warning when browser storage cannot save · server sibling-prefix path-containment fix · dead code removal in Team view. Regression tests added (22 total, all passing).
