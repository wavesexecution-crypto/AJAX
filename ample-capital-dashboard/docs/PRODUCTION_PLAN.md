# AMPL Capital Operating System — Production Build Plan

*Current state: a working **local-development** system (this increment) — persistent server-side store, import centre, configuration, unified search, audit. This plan defines the route from that foundation to a production multi-user system. Nothing here claims regulatory approval; legal/compliance review gates every phase (see OWNER_CONFIRMATION_REGISTER.md OC-01…OC-06, OC-27+).*

## Implemented now (local-dev architecture)
- **Server API** (`server.js`, Node stdlib): static SPA + JSON API; **persistent JSON file store** at `data/store.json` (atomic tmp+rename writes, optimistic-concurrency `stateVersion` with 409 on stale saves).
- **Auth scaffolding:** optional `AMPL_ADMIN_TOKEN` bearer token; when unset, health reports `authMode:"open-local-dev"` and actor role headers are spoofable demo controls. Role checks (`can()`) are enforced server-side per endpoint in both modes.
- **Import Centre:** CSV/XLSX/JSON upload → server parse → column mapping (auto-suggested) → preview with row-level validation & duplicate detection → commit (skip-duplicates default, or explicit update with before-images) → raw file retained server-side with sha256 + retention date → **rollback** per batch. Provenance on every imported record (file, batch, timestamp, uploader, mapping). XLSX: first worksheet, shared/inline strings, cached formula values; Excel serial dates flagged, not guessed.
- **Unified records & search:** typed entities (leads/clients/tasks/tickets/engagements) + generic `records` with custom types/fields/tags/links; global search across all with pagination; sensitive-flagged fields excluded from search/export; bulk assign/tag; saved views (browser-local).
- **Configuration:** custom fields, vocabularies (stages/categories/segments), record types, workflow templates, retention days — admin-only, audit-logged, no code changes.
- **Audit:** server-side append-only trail inside the store (all mutations: state saves, imports, rollbacks, patches, schema, backup/restore, purge), capped at 2,000 entries in local dev.
- **Backup/restore:** JSON envelope export/import (Admin), demo reseed endpoint.

## Target production architecture
| Concern | Local dev now | Production target |
|---|---|---|
| Database | JSON file, single process | PostgreSQL (managed), migrations (versioned, reversible), row-level versioning + transactions |
| AuthN | Optional shared bearer token | OIDC/IdP or email+password with MFA; short-lived sessions; user lifecycle (invite/disable/leaver) |
| AuthZ | Role matrix checked server-side; actor header spoofable in open mode | Server-derived identity only; RBAC + attribute rules (entity/division ownership); permission tests in CI |
| Tenancy | Single company store | Single-company deployment with division (NBFC/Wealth/Asset Mgmt/Advisors) scoping; tenant-ready schema keys |
| Files | `data/uploads/` on disk, retention metadata | Object storage with encryption at rest, per-file ACLs, retention enforcement job, malware scanning |
| Audit | In-store list, cap 2,000 | Append-only table/WORM export, hash-chaining optional, SIEM forwarding, retention per policy |
| Transport/security | Loopback HTTP | TLS everywhere, security headers, rate limiting, dependency/appsec scanning, secrets in a manager (never source) |
| Backups | Manual JSON export | Automated scheduled backups + **tested restore drills**, RPO/RTO targets set by owner |
| Deployment | `node server.js` | Containerised service behind a reverse proxy, staging env, CI running the full test suite, health/metrics/logging, rollback procedure |
| Concurrency | Whole-state version check (409) | Per-record versions/ETags, transactional imports, idempotent import batches |
| Integrations | None | Owner-approved connectors only (website form webhook with secret server-side; app/LOS status references). No scraping, no credential handling, no portal automation |
| Sensitive data | Demo data only; sensitive custom fields masked in search/export | Field-level encryption/redaction policy per owner-confirmed data classes; retention/erasure jobs; access reviews |

## Phases & exit gates
- **Phase 0 — Owner inputs:** complete `COMPANY_ONBOARDING_CHECKLIST.md` + register OC-01…OC-06, OC-27+. *Gate: signed data inventory, systems-of-record map, retention intent.*
- **Phase 1 — Production foundation:** swap file store for PostgreSQL behind the same envelope/API shape; real auth; migrations; backups + restore drill; TLS. *Gate: two concurrent users, permission/rollback tests green in CI, restore drill passed.*
- **Phase 2 — Company data onboarding:** import AMPL's real (consented) datasets through the Import Centre with confirmed mappings/dedupe rules; configure stages/fields/workflows from owner-confirmed processes; website-form connector if approved. *Gate: reconciliation counts signed off per dataset; duplicate report reviewed.*
- **Phase 3 — Controls:** retention/erasure automation, export approvals if defined (OC-12), scheduled reports (OC-22), monitoring/alerting. *Gate: privacy-control tests (search/export masking) green.*
- **Phase 4 — Pilot & go-live:** pilot group, parallel run, training, incident/breach process, periodic access reviews. *Gate: OC-24…OC-26.*

## Hard boundaries (unchanged)
No PAN/Aadhaar/bank/holdings/KYC-document fields without explicit owner-confirmed need + controls; no trade execution, money movement, loan origination, or investment advice; no connection to client apps/portals except owner-approved, credential-free deep links or status references.
