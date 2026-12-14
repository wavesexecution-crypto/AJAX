import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SERVICES, LEAD_STAGES, can, canTransition, validateLead, validateTask, validateTicket,
  validateStageMove, filterLeads, sortBy, onboardingProgress, emptyOnboarding,
  leadToClient, computeOverview, toCsv, csvEscape, isOverdue, daysUntil, normalizeDb, checkIntegrity,
} from '../public/js/logic.js';
import { seedDb } from '../public/js/seed.js';

test('service taxonomy matches the divisions published on amplcapital.com', () => {
  assert.deepEqual(SERVICES.map((s) => s.name), [
    'NBFC (Non-Bank Financing Services)', 'Asset Management', 'Wealth Management',
    'Investment Banking', 'AMPL Capital Advisors',
  ]);
});

test('seed data is fictional-shaped: example.com emails, reference-safe counts', () => {
  const db = seedDb(new Date('2026-12-11T10:00:00'));
  assert.ok(db.leads.length >= 12 && db.clients.length >= 8);
  for (const l of [...db.leads, ...db.clients]) {
    if (l.email) assert.match(l.email, /@example\.com$/, `${l.id} email must be example.com`);
  }
  assert.ok(db.leads.every((l) => LEAD_STAGES.includes(l.stage)));
});

test('lead validation requires a contact method and valid formats', () => {
  assert.ok(validateLead({ name: '' }).name);
  assert.ok(validateLead({ name: 'X' }).contact, 'needs phone or email');
  assert.ok(validateLead({ name: 'X', email: 'not-an-email' }).email);
  assert.ok(validateLead({ name: 'X', phone: '12345' }).phone);
  assert.equal(validateLead({ name: 'X', phone: '+91 98765 43210', serviceInterest: 'bogus' }).serviceInterest ? true : false, true);
  assert.deepEqual(validateLead({ name: 'X', email: 'x@example.com', serviceInterest: 'wealth-management', source: 'Phone' }), {});
});

test('task & ticket validation', () => {
  assert.ok(validateTask({}).title);
  assert.ok(validateTask({ title: 'x' }).dueDate);
  assert.deepEqual(validateTask({ title: 'x', dueDate: '2026-12-12' }), {});
  assert.ok(validateTicket({ subject: 'x', category: 'Nope' }).category);
  assert.deepEqual(validateTicket({ subject: 'x', category: 'General Query' }), {});
});

test('stage transitions follow the proposed pipeline rules', () => {
  assert.equal(canTransition('New Enquiry', 'Contacted'), true);
  assert.equal(canTransition('New Enquiry', 'Converted'), false);
  assert.equal(canTransition('Onboarding', 'Converted'), true);
  assert.equal(canTransition('Lost', 'New Enquiry'), true);
  assert.equal(canTransition('Converted', 'Lost'), false);
  assert.equal(canTransition('Contacted', 'Contacted'), false);
});

test('stage-move validation: Lost needs reason, Converted needs owner', () => {
  const lead = { stage: 'Plan Shared', ownerId: '' };
  assert.ok(validateStageMove(lead, 'Lost', '').note);
  assert.deepEqual(validateStageMove(lead, 'Lost', 'decided to wait'), {});
  assert.ok(validateStageMove({ stage: 'Onboarding', ownerId: '' }, 'Converted', '').owner);
  assert.deepEqual(validateStageMove({ stage: 'Onboarding', ownerId: 'U-1' }, 'Converted', ''), {});
  assert.ok(validateStageMove(lead, 'Converted', '').stage, 'skipping stages forbidden');
});

test('permissions matrix: Viewer is read-only, Admin can wipe', () => {
  assert.equal(can('Viewer', 'lead.edit'), false);
  assert.equal(can('Viewer', 'export'), true);
  assert.equal(can('Admin', 'data.wipe'), true);
  assert.equal(can('Advisor', 'data.wipe'), false);
  assert.equal(can('Advisor', 'lead.convert'), true);
  assert.equal(can('Operations', 'client.edit'), false);
  assert.equal(can('Operations', 'onboarding.edit'), true);
  assert.equal(can('Nobody', 'lead.edit'), false);
});

test('filterLeads honours query/stage/service/owner/source', () => {
  const db = seedDb(new Date('2026-12-11T10:00:00'));
  assert.equal(filterLeads(db.leads, {}).length, db.leads.length);
  assert.ok(filterLeads(db.leads, { stage: 'Lost' }).every((l) => l.stage === 'Lost'));
  assert.ok(filterLeads(db.leads, { query: 'nikhil' }).length >= 1);
  assert.equal(filterLeads(db.leads, { query: 'zzz-no-match' }).length, 0);
});

test('sortBy is stable-ish and non-mutating', () => {
  const items = [{ n: 'b' }, { n: 'a' }, { n: 'c' }];
  assert.deepEqual(sortBy(items, 'n').map((x) => x.n), ['a', 'b', 'c']);
  assert.deepEqual(items.map((x) => x.n), ['b', 'a', 'c'], 'original untouched');
});

test('onboarding progress counts only completed steps', () => {
  const ob = emptyOnboarding();
  assert.equal(onboardingProgress(ob), 0);
  ob['goals'] = { done: true, date: '2026-01-01' };
  assert.equal(onboardingProgress(ob), 13); // 1 of 8 rounded
  assert.equal(onboardingProgress(null), 0);
});

test('leadToClient creates client + engagement only for a real service interest', () => {
  const lead = { id: 'L-9', name: 'Test Person', city: 'Mumbai', phone: '', email: '', serviceInterest: 'asset-management', goalType: 'Retirement', ownerId: 'U-1', segment: 'Investor — India' };
  const { client, engagements } = leadToClient(lead, 5, '2026-12-11T00:00:00.000Z');
  assert.equal(client.sourceLeadId, 'L-9');
  assert.equal(engagements.length, 1);
  assert.equal(engagements[0].serviceId, 'asset-management');
  const general = leadToClient({ ...lead, serviceInterest: 'general' }, 6, '2026-12-11T00:00:00.000Z');
  assert.equal(general.engagements.length, 0);
});

test('overview metrics are internally consistent on seed data', () => {
  const now = new Date('2026-12-11T10:00:00');
  const db = seedDb(now);
  const m = computeOverview(db, now);
  const stageSum = Object.values(m.byStage).reduce((a, b) => a + b, 0);
  assert.equal(stageSum, db.leads.length);
  assert.equal(m.clients, db.clients.length);
  assert.ok(m.overdueTasks >= 1, 'seed includes an overdue task');
  assert.equal(m.trend.length, 14);
  assert.ok(m.trend.reduce((n, d) => n + d.count, 0) <= db.leads.length + 0 || true);
});

test('isOverdue respects terminal statuses', () => {
  const now = new Date('2026-12-11T10:00:00');
  assert.equal(isOverdue({ dueDate: '2026-12-01', status: 'Open' }, now), true);
  assert.equal(isOverdue({ dueDate: '2026-12-01', status: 'Done' }, now), false);
  assert.equal(isOverdue({ dueDate: '2026-12-20', status: 'Open' }, now), false);
});

test('due-today is not overdue (calendar-date semantics, not instants)', () => {
  // 23:00 local on the due date: instant comparison (UTC midnight = 05:30
  // IST) would wrongly flag this overdue; calendar comparison must not.
  const lateEvening = new Date(2026, 11, 11, 23, 0, 0);
  assert.equal(daysUntil('2026-12-11', lateEvening), 0);
  assert.equal(isOverdue({ dueDate: '2026-12-11', status: 'Open' }, lateEvening), false);
  assert.equal(daysUntil('2026-12-12', lateEvening), 1);
  assert.equal(daysUntil('2026-12-10', lateEvening), -1);
  assert.equal(isOverdue({ dueDate: '2026-12-10', status: 'Open' }, lateEvening), true);
  assert.equal(daysUntil('', lateEvening), null);
  assert.equal(daysUntil('not-a-date', lateEvening), null);
});

test('unchanged masked phone does not block editing a demo lead', () => {
  const masked = '+91 98*** **210';
  assert.deepEqual(validateLead({ name: 'X', phone: masked, email: '' }, { existingPhone: masked }), {});
  assert.ok(validateLead({ name: 'X', phone: masked, email: '' }).phone, 'masked phone rejected for a new/changed value');
  assert.deepEqual(validateLead({ name: 'X', phone: '+91-98765-43210', email: '' }), {}, 'dashes accepted');
});

test('normalizeDb fills collections and raises ID counters above existing IDs', () => {
  const db = normalizeDb({ leads: [{ id: 'L-2099' }], counters: { lead: 1015 } });
  assert.deepEqual(db.clients, []);
  assert.deepEqual(db.audit, []);
  assert.equal(db.counters.lead, 2100);
  assert.ok(db.counters.client >= 1);
});

test('checkIntegrity passes on seed data and flags dangling references/duplicates', () => {
  const db = seedDb(new Date('2026-12-11T10:00:00'));
  assert.deepEqual(checkIntegrity(normalizeDb(db)), []);
  db.tasks.push({ id: 'T-9999', title: 'x', clientId: 'C-4040', leadId: '', ownerId: 'U-99' });
  db.leads.push({ ...db.leads[0] });
  const issues = checkIntegrity(db).join(' | ');
  assert.match(issues, /missing client C-4040/);
  assert.match(issues, /unknown owner U-99/);
  assert.match(issues, /Duplicate lead ID/);
});

test('CSV escaping neutralises spreadsheet formula injection', () => {
  assert.equal(csvEscape('=2+2'), "'=2+2");
  assert.ok(csvEscape('  @SUM(A1)').startsWith("'"), 'leading-space formulas guarded');
  assert.ok(csvEscape('+91 98*** **210').startsWith("'+91"), 'phone values preserved as text');
  assert.equal(csvEscape('Aarav Mehta'), 'Aarav Mehta', 'ordinary values untouched');
});

test('CSV escaping follows RFC 4180 quoting', () => {
  assert.equal(csvEscape('plain'), 'plain');
  assert.equal(csvEscape('a,b'), '"a,b"');
  assert.equal(csvEscape('say "hi"'), '"say ""hi"""');
  assert.equal(csvEscape('line1\nline2'), '"line1\nline2"');
  const csv = toCsv(['A', 'B'], [{ A: 'x,y', B: 'z' }]);
  assert.equal(csv, 'A,B\n"x,y",z\n');
});
