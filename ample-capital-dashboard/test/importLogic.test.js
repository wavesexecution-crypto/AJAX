import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TARGET_FIELDS, autoMap, naturalKey, findDuplicate, normalizeDateValue,
  validateFieldValue, transformRow, resolveServiceId, resolveOwnerId,
} from '../public/js/importLogic.js';
import { canTransition } from '../public/js/logic.js';

const users = [
  { id: 'U-1', name: 'Rohan Kapoor (Demo)' },
  { id: 'U-2', name: 'Sana Merchant (Demo)' },
];

test('autoMap matches headers to fields by alias and never double-assigns', () => {
  const map = autoMap(['Full Name', 'E-mail Address', 'Mobile', 'City', 'Random Notes Col', 'Email'], 'leads');
  assert.equal(map[0], 'name');
  assert.equal(map[1], 'email');
  assert.equal(map[2], 'phone');
  assert.equal(map[3], 'city');
  assert.equal(map[4], null);
  assert.equal(map[5], null, 'second email column not double-mapped');
});

test('natural keys prefer email, fall back to phone digits; tasks by title', () => {
  assert.equal(naturalKey('leads', { email: 'A@X.com', phone: '+91 98' }), 'email:a@x.com');
  assert.equal(naturalKey('clients', { phone: '+91 98765 43210' }), 'phone:919876543210');
  assert.equal(naturalKey('tasks', { title: ' Call ' }), 'title:call');
  assert.equal(naturalKey('records', { title: 'x' }), null);
  const existing = [{ id: 'L-1', email: 'a@x.com' }];
  assert.equal(findDuplicate(existing, 'leads', { email: 'a@x.com' }).id, 'L-1');
  assert.equal(findDuplicate(existing, 'leads', { email: 'b@x.com' }), null);
});

test('normalizeDateValue accepts ISO and DD/MM/YYYY, rejects garbage', () => {
  assert.equal(normalizeDateValue('2026-12-11'), '2026-12-11');
  assert.equal(normalizeDateValue('11/12/2026'), '2026-12-11');
  assert.equal(normalizeDateValue('1-2-2026'), '2026-02-01');
  assert.equal(normalizeDateValue('not a date'), null);
  assert.equal(normalizeDateValue(''), null);
});

test('validateFieldValue enforces required, email, phone, service, select', () => {
  const byKey = (k) => TARGET_FIELDS.leads.find((f) => f.key === k);
  assert.ok(validateFieldValue(byKey('name'), ''));
  assert.equal(validateFieldValue(byKey('name'), 'Aarav'), null);
  assert.ok(validateFieldValue(byKey('email'), 'nope'));
  assert.equal(validateFieldValue(byKey('email'), 'a@x.com'), null);
  assert.ok(validateFieldValue(byKey('phone'), '123'));
  assert.equal(validateFieldValue(byKey('serviceInterest'), 'Wealth Management'), null);
  assert.ok(validateFieldValue(byKey('serviceInterest'), 'Crypto Scam Fund'));
  assert.ok(validateFieldValue(byKey('source'), 'Carrier Pigeon'));
  assert.equal(validateFieldValue(byKey('source'), 'whatsapp'), null);
});

test('transformRow resolves owner names and service names; errors unknown owners', () => {
  const headers = ['Full Name', 'Email', 'Service Interest', 'Owner'];
  const mapping = ['name', 'email', 'serviceInterest', 'ownerId'];
  const good = transformRow('leads', headers, ['Aarav Mehta', 'a@x.com', 'Wealth Management', 'Sana Merchant'], mapping, users);
  assert.deepEqual(good.errors, []);
  assert.equal(good.obj.serviceInterest, 'wealth-management');
  assert.equal(good.obj.ownerId, 'U-2');
  const bad = transformRow('leads', headers, ['Aarav Mehta', 'a@x.com', '', 'Ghost Person'], mapping, users);
  assert.ok(bad.errors.some((e) => e.includes('Ghost Person')));
  assert.equal(resolveServiceId('NBFC (Non-Bank Financing Services)'), 'nbfc');
  assert.equal(resolveServiceId('bogus'), null);
  assert.equal(resolveOwnerId('U-1', users), 'U-1');
  assert.equal(resolveOwnerId('nobody', users), null);
});

test('lead stage transitions remain enforced for built-in stages (config stages are additive only in UI)', () => {
  assert.equal(canTransition('New Enquiry', 'Converted'), false);
  assert.equal(canTransition('Onboarding', 'Converted'), true);
});
