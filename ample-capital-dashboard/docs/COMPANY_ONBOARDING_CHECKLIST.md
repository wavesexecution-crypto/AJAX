# AMPL Capital — Data Onboarding Checklist

*What the company must supply before real data is ingested. The Import Centre is ready for these inputs today (demo data only until Phase 0 sign-off). Tick-off owned by AMPL; versions/dates recorded per item.*

## 1. Datasets to supply (CSV / XLSX / JSON via Import Centre)
For each: a sample file (even 20 rows), a data dictionary (column → meaning), the natural/dedupe key proposed, and expected row counts.
- [ ] Enquiries/leads history (source, service interest, stage, owner if known)
- [ ] Clients/relationships (segment, advisor, goals, consent status — **statuses only, no PAN/Aadhaar/bank/KYC documents**)
- [ ] Open tasks/follow-ups and support cases (with owners/due dates if tracked)
- [ ] Service engagements per division (NBFC / Asset Management / Wealth / Investment Banking / Advisors)
- [ ] Document inventory (file name, type, owner, retention — metadata only unless a secure vault is approved)
- [ ] Any existing registers/spreadsheets to retire or reconcile (counts for sign-off)

## 2. Schema & quality decisions
- [ ] Column mapping confirmation per dataset (Import Centre auto-suggests; owner approves)
- [ ] Required fields per record type; validation strictness (reject vs warn)
- [ ] Duplicate rules (natural keys) and conflict mode default (skip vs update)
- [ ] Restricted/sensitive field list (masked in search/exports) and who may unmask
- [ ] Retention periods per data class + raw-upload retention; deletion/erasure process

## 3. Organisation, roles & permissions
- [ ] Dashboard user list (name, email) and role per person (Admin/Advisor/Operations/Viewer or revised matrix)
- [ ] Division scoping (who sees NBFC vs Wealth vs Asset Management data)
- [ ] Assignment rules (round-robin/owner-based/manual) and leaver handover process

## 4. Workflows to configure (no hard-coded policy is assumed)
- [ ] Pipeline stages per queue (enquiry, onboarding, support) and allowed transitions
- [ ] Qualification & conversion criteria; Lost/closed reasons
- [ ] Onboarding steps per division (names + external-system verifications, status only)
- [ ] SLA/due-date targets per priority; reminder channels (email/WhatsApp/phone) + consent basis
- [ ] Approval points if any (who approves what — lending decisions stay in the lending system)
- [ ] Support categories, grievance routing (incl. published investor-grievance channel), escalation

## 5. Systems & integrations (boundaries)
- [ ] Systems of record per division (lending system, PMS/AIF operations, AMPL Wealth app, accounting)
- [ ] Website contact-form destination today + who administers the site (for an approved connector)
- [ ] Any sanctioned status feeds/deep links; explicit confirmation that portal/app automation is out of scope
- [ ] Reporting pack owners actually review (definitions, frequency, recipients)

## 6. Governance & go-live
- [ ] Registration currency check (RBI NBFC, PMS, IA, AIF, RERA numbers as published; OC-01)
- [ ] Privacy owner + breach/access-request process (OC-03…OC-06)
- [ ] Hosting/IT owner, backup expectations, pilot group, success criteria, training plan (OC-24…OC-26)
- [ ] Sign-off: datasets reconciled (created/skipped/error counts per batch), rollback tested, audit trail reviewed
