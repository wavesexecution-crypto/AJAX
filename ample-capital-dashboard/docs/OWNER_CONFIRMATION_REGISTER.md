# Owner Confirmation Register — Ample Capital Dashboard

*Every item below needs a decision from Ample Capital's owner (or their legal/compliance adviser) before the phase that depends on it. "Interim default" = what the prototype does meanwhile. **No item in this register may be resolved by invention or assumption.***

## A. Identity, compliance & privacy (blocks Phase 0–1)

| ID | Question | Why it matters | Interim default |
|---|---|---|---|
| OC-01 | Confirm currency/validity of the published registrations (RBI NBFC B-13.02494; PMS INP000006101; IA INA000019859; AIF INVICTO/VALIDUS; RERA A51900022993) and display duties per entity | Numbers are published in the site footer; any compliance register must use verified-current values only | Reproduced as published; no validity claim made |
| OC-02 | What is the legal basis for "advice" language: distribution-only, or SEBI investment-adviser registration? | Determines what the system may record/recommend and required disclosures | Distribution-only recording; no advice features |
| OC-03 | Who is accountable for personal-data protection (DPDP), and is there a published privacy/grievance route? | Roles, breach duties, and client rights need a named owner | Status-flag only; no retention/erasure automation |
| OC-04 | What personal data may the dashboard hold, for how long, and what are erasure/retention rules? | Defines schema minimisation and deletion workflows | Minimal fields; nothing sensitive; manual reseed only |
| OC-05 | How is consent captured today (website form, paper, in-person) and what evidence is kept? | Intake design and consent-record entity (Phase 2) | Consent tracked as recorded/not-recorded status |
| OC-06 | What happens on a data breach or client access/erasure request today? | Incident process must exist before real data (Phase 4) | Documented in plan only; no real data held |

## B. Process definitions (blocks Phase 2 unless noted)

| ID | Question | Why it matters | Interim default |
|---|---|---|---|
| OC-07 | What are the actual pipeline stages, in order, and exit reasons? | Replaces proposed stages with the firm's real vocabulary | Proposed stages ("come → plan → grow") |
| OC-08 | What qualifies an enquiry for a discovery meeting vs rejection/queue? | Qualification rules and SLAs | Owner + stage rules only |
| OC-09 | What must be true before a lead becomes a client? Who may convert? | Conversion is the highest-integrity transition in the system | Owner required; no approver |
| OC-10 | What are the real onboarding steps and document names (names only — never values)? | Checklist content; external-system boundary | Proposed 8-step status-only checklist |
| OC-11 | What review/follow-up cadence applies per service (e.g. annual plan reviews)? | Reminder logic and task generation | Manual tasks only |
| OC-12 | Do approvals exist anywhere (conversion, onboarding sign-off, exports)? If yes: who approves what, at what thresholds? | **No approval behaviour may be built until this is answered** | None built |
| OC-13 | What are the real support categories, response targets, and the complaint/grievance route (incl. SCORES signposting)? | Separates guidance from regulated complaints | Proposed guidance categories; no SLAs |
| OC-14 | How are enquiries/tasks assigned (round-robin, advisor-owned, manual)? Any capacity rules? | Assignment behaviour and workload reporting | Manual owner assignment |
| OC-15 | What are the exact roles and who holds them; what is the leaver process? | Production RBAC and account lifecycle | Proposed 4-role matrix; demo users |
| OC-16 | How are duplicate enquiries/clients detected and merged today? | Data-integrity rules for intake | None (checker flags ID/reference issues only) |
| OC-17 | Where do website-form enquiries go today, and who administers the website? | The only legitimate intake integration pathing (Phase 2) | Manual entry; no integration |

## C. People, systems & go-live (blocks Phase 1–4 gates)

| ID | Question | Why it matters | Interim default |
|---|---|---|---|
| OC-18 | Which external systems hold KYC, documents, holdings, and portal accounts — and who provides access evidence for any status sync? | Integration boundaries; prevents duplicate unsafe storage | Record status only; no connections |
| OC-19 | What spreadsheets/CRMs/registers exist today that must migrate or retire? | Migration scope and data-quality rules | Fictional seed only |
| OC-20 | Regulation check: current RBI NBFC, SEBI PMS/AIF/IA, SEBI LODR (listed entity), and RERA norms as applicable to this tool | Legal review must precede production claims | General context only; no compliance claim made |
| OC-21 | Which communication channels/reminders are approved (email, SMS, WhatsApp), with what templates and consent basis? | Notification features may not be built on assumed channels | None built |
| OC-22 | Which reports does the owner actually review, and how often? | Report definitions and scheduling | Prototype's computed views + CSV |
| OC-23 | NBFC lending is a core verified business line: which system originates/underwrites/disburses loans, and may the dashboard record status references? Any fee/commission tracking requirement? | **No lending or finance module exists or may be inferred**; site publishes no lending criteria or fees | Absent; entity lending/accounting systems assumed as boundary |
| OC-24 | Who owns hosting/IT, budget, domain, and backup retention for production? | Phase 1 deployment and restore duties | Local loopback demo |
| OC-25 | Who pilots the system, with what success criteria and parallel-run period? | Phase 4 gate | Not applicable (demo) |
| OC-26 | Are known site defects to be fixed (template-leftover Denver JSON-LD address, WhatsApp text still naming Credent, route typos `finacial-results`/`statury-auditors`/`brouchers`, "Credit Realigment", ©2025 footer)? | Dashboard and website should tell one consistent story; wrong-address schema is a data-quality risk | Flagged in dossier; unchanged |

## D. Company data onboarding inputs (blocks Phase 2 data ingestion)

| ID | Question | Why it matters | Interim default |
|---|---|---|---|
| OC-27 | Which datasets will be supplied (enquiries, clients, tasks, support, engagements, document inventory) — sample files + data dictionaries + expected counts? | Import Centre mappings/dedupe need owner-approved schemas | Demo seed only; sample CSV provided in Import Centre |
| OC-28 | What are the natural/dedupe keys and conflict policy per dataset (skip vs update)? | Prevents silent overwrites; rollback relies on batch provenance | Skip-duplicates default; update only by explicit choice |
| OC-29 | Which fields are restricted/sensitive (masked in search/exports) and who may see them? | Field-level controls in Configuration | None marked sensitive in demo schema |
| OC-30 | Retention periods per data class + raw-upload retention; erasure process owner? | Purge/retention settings now configurable; legal basis pending | 365-day raw-file retention setting; manual purge |
| OC-31 | Division scoping: who may see NBFC vs Wealth vs Asset Management vs Advisors data? | Production authorization beyond the 4-role matrix | Single-company demo; all roles see demo data |

*Owner sign-off: name / date per item. Until OC-01…OC-06 are answered, the system must not hold real personal data. Until OC-12 and OC-23 are answered, no approval or finance features may be designed. Until OC-27…OC-31 are answered, no real company datasets may be ingested.*
