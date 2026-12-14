import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server.js';
import { autoMap } from '../public/js/importLogic.js';

// Minimal stored-ZIP XLSX fixture builder (same approach as fileparse.test.js).
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();
const crc32 = (buf) => { let crc = 0xffffffff; for (const b of buf) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; };
function zipStore(entries) {
  const locals = [], centrals = []; let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8'); const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28); central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
function sampleXlsx(headers, rows) {
  const sharedVals = [...headers, ...rows.flat()];
  const shared = `<?xml version="1.0"?><sst>${sharedVals.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`;
  const idx = (v) => sharedVals.indexOf(v);
  const col = (i) => String.fromCharCode(65 + i);
  const mkRow = (r, vals) => `<row r="${r}">` + vals.map((v, i) => `<c r="${col(i)}${r}" t="s"><v>${idx(v)}</v></c>`).join('') + `</row>`;
  const sheet = `<?xml version="1.0"?><worksheet><sheetData>${mkRow(1, headers)}${rows.map((r, i) => mkRow(i + 2, r)).join('')}</sheetData></worksheet>`;
  return zipStore([
    { name: 'xl/sharedStrings.xml', data: Buffer.from(shared) },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from(sheet) },
  ]);
}

let server, base, dataDir, tokenServer, tokenBase, tokenDir;
const admin = { 'x-ampl-actor': 'U-1', 'Content-Type': 'application/json' };
const viewer = { 'x-ampl-actor': 'U-4', 'Content-Type': 'application/json' };

before(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'ampl-api-'));
  server = createServer({ dataDir, adminToken: '' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  tokenDir = mkdtempSync(join(tmpdir(), 'ampl-api-tok-'));
  tokenServer = createServer({ dataDir: tokenDir, adminToken: 'tok123456789' });
  await new Promise((r) => tokenServer.listen(0, '127.0.0.1', r));
  tokenBase = `http://127.0.0.1:${tokenServer.address().port}`;
});
after(() => {
  server.close(); tokenServer.close();
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(tokenDir, { recursive: true, force: true });
});

const getState = async (b = base) => (await fetch(`${b}/api/state`, { headers: admin })).json();
const post = async (b, path, body, headers = admin) => {
  const res = await fetch(`${b}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
};
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

test('health reports open-local-dev mode and counts when no token is set', async () => {
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.ok, true);
  assert.equal(health.authMode, 'open-local-dev');
  assert.ok(health.counts.leads >= 12);
});

test('state PUT enforces optimistic concurrency (409 on stale version)', async () => {
  const env = await getState();
  const stale = await fetch(`${base}/api/state`, { method: 'PUT', headers: admin, body: JSON.stringify({ baseVersion: env.stateVersion + 99, data: env.data }) });
  assert.equal(stale.status, 409);
  const okRes = await fetch(`${base}/api/state`, { method: 'PUT', headers: admin, body: JSON.stringify({ baseVersion: env.stateVersion, data: env.data }) });
  assert.equal(okRes.status, 200);
  const okBody = await okRes.json();
  assert.equal(okBody.stateVersion, env.stateVersion + 1);
});

test('import commit: creates valid rows, skips duplicates, reports errors, keeps provenance; rollback removes creations', async () => {
  const csv = [
    'Full Name,Email,Phone,City,Service Interest,Owner',
    'Test Import Person,test.import@example.com,+91 98765 43210,Mumbai,Wealth Management,Sana Merchant',
    'Aarav Mehta,aarav.mehta@example.com,+91 98111 11111,Mumbai,Wealth Management,',
    'Bad Row,not-an-email,,,',
  ].join('\n');
  const parsed = await post(base, '/api/parse', { filename: 'leads.csv', dataBase64: b64(csv) });
  assert.equal(parsed.status, 200);
  assert.deepEqual(parsed.body.headers, ['Full Name', 'Email', 'Phone', 'City', 'Service Interest', 'Owner']);
  const mapping = autoMap(parsed.body.headers, 'leads');
  const commit = await post(base, '/api/import/commit', {
    filename: 'leads.csv', dataBase64: b64(csv), targetType: 'leads', mapping, mode: 'skip',
  });
  assert.equal(commit.status, 200);
  assert.equal(commit.body.created, 1);
  assert.equal(commit.body.skipped, 1);
  assert.ok(commit.body.errors.length >= 1);
  assert.ok(commit.body.rawFile?.storedName, 'raw upload retained with batch');

  const env = await getState();
  const lead = env.data.leads.find((l) => l.email === 'test.import@example.com');
  assert.ok(lead, 'imported lead persisted');
  assert.equal(lead.serviceInterest, 'wealth-management');
  assert.equal(lead.ownerId, 'U-2');
  assert.equal(lead.provenance.batchId, commit.body.batchId);
  assert.equal(lead.provenance.sourceFile, 'leads.csv');

  const search = await (await fetch(`${base}/api/search?q=test.import`, { headers: admin })).json();
  assert.ok(search.results.some((r) => r.id === lead.id));

  const rb = await post(base, `/api/imports/${commit.body.batchId}/rollback`, {});
  assert.equal(rb.status, 200);
  assert.equal(rb.body.removed, 1);
  const env2 = await getState();
  assert.ok(!env2.data.leads.some((l) => l.id === lead.id), 'rolled-back lead removed');
  const rb2 = await post(base, `/api/imports/${commit.body.batchId}/rollback`, {});
  assert.equal(rb2.status, 409);
});

test('XLSX records import captures custom fields; sensitive fields stay out of search', async () => {
  // mark a field sensitive first
  const env = await getState();
  const schema = { ...env.data.schema, fields: [{ key: 'secret_ref', label: 'Secret Ref', type: 'text', entity: 'record', sensitive: true }] };
  const put = await fetch(`${base}/api/schema`, { method: 'PUT', headers: admin, body: JSON.stringify({ schema }) });
  assert.equal(put.status, 200);

  const xlsx = sampleXlsx(['Application', 'Amount', 'secret_ref'], [['Acme Bridge Loan', '2500000', 'SECRET123']]);
  const commit = await post(base, '/api/import/commit', {
    filename: 'loans.xlsx', dataBase64: xlsx.toString('base64'), targetType: 'records',
    recordType: 'Loan Application', mapping: ['title', 'field:Amount', 'field:secret_ref'], mode: 'skip',
  });
  assert.equal(commit.status, 200, JSON.stringify(commit.body));
  assert.equal(commit.body.created, 1);

  const bySecret = await (await fetch(`${base}/api/search?q=SECRET123`, { headers: admin })).json();
  assert.equal(bySecret.total, 0, 'sensitive values are not searchable');
  const byTitle = await (await fetch(`${base}/api/search?q=Acme`, { headers: admin })).json();
  assert.equal(byTitle.total, 1);
  assert.ok(!('secret_ref' in (byTitle.results[0].fields || {})), 'sensitive field masked in results');
  assert.equal(byTitle.results[0].fields.Amount, '2500000');
});

test('entity PATCH enforces role permissions (Viewer 403, Admin 200)', async () => {
  const env = await getState();
  const task = env.data.tasks.find((t) => t.status === 'Open');
  const asViewer = await fetch(`${base}/api/entities/tasks/${task.id}`, { method: 'PATCH', headers: viewer, body: JSON.stringify({ patch: { title: 'Hijacked' } }) });
  assert.equal(asViewer.status, 403);
  const asAdmin = await fetch(`${base}/api/entities/tasks/${task.id}`, { method: 'PATCH', headers: admin, body: JSON.stringify({ patch: { priority: 'High' } }) });
  assert.equal(asAdmin.status, 200);
  const body = await asAdmin.json();
  assert.equal(body.entity.priority, 'High');
});

test('token mode requires bearer auth for API state', async () => {
  const noAuth = await fetch(`${tokenBase}/api/state`);
  assert.equal(noAuth.status, 401);
  const withAuth = await fetch(`${tokenBase}/api/state`, { headers: { Authorization: 'Bearer tok123456789' } });
  assert.equal(withAuth.status, 200);
  const health = await (await fetch(`${tokenBase}/api/health`)).json();
  assert.equal(health.authMode, 'token');
});
