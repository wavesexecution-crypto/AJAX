// AMPL Capital Dashboard — local server (Node stdlib only, no dependencies).
// Serves the SPA from public/ and a JSON API backed by a persistent local
// file store (data/store.json). This is the LOCAL DEVELOPMENT architecture:
// authentication is scaffolding (AMPL_ADMIN_TOKEN env var; when unset the API
// reports authMode "open-local-dev" and actor role headers are spoofable).
// Never expose this server beyond loopback until production auth/database
// land — see docs/PRODUCTION_PLAN.md.
import { createServer as httpCreateServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createStore, defaultSchema } from './server/store.js';
import { parseUpload, ParseError } from './server/fileparse.js';
import { seedDb } from './public/js/seed.js';
import {
  SERVICES, LEAD_SOURCES, SEGMENTS, TICKET_CATEGORIES, can as canRole,
  normalizeDb, emptyOnboarding, validateLead, validateTask, validateTicket,
} from './public/js/logic.js';
import { TARGET_FIELDS, transformRow, findDuplicate, resolveOwnerId } from './public/js/importLogic.js';
import {
  buildSystemInstruction, contextSnapshot, TOOL_CATALOG, routeIntent,
  executeReadTool, proposeCreateTask, validatePendingAction, draftReply, createRateLimiter,
} from './server/assistant.js';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PROJECT = join(ROOT, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};
const MAX_BODY = 15 * 1024 * 1024;
const KIND_PREFIX = { leads: 'L', clients: 'C', tasks: 'T', tickets: 'S', engagements: 'E', records: 'R' };
const KIND_ACTION = { leads: 'lead.edit', clients: 'client.edit', tasks: 'task.edit', tickets: 'ticket.edit', records: 'client.edit', engagements: 'engagement.edit' };

// True only for ROOT itself or a path strictly beneath it.
export function isPathInsideRoot(root, filePath) {
  return filePath === root || filePath.startsWith(root + sep);
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const sanitizeName = (n) => basename(String(n || 'upload')).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'upload';

function nextId(data, kind) {
  const key = { leads: 'lead', clients: 'client', tasks: 'task', tickets: 'ticket', engagements: 'engagement', records: 'record' }[kind];
  if (!Number.isFinite(data.counters[key])) data.counters[key] = 1001;
  return `${KIND_PREFIX[kind]}-${data.counters[key]++}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Request body too large.'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function createServer(opts = {}) {
  const dataDir = opts.dataDir || join(PROJECT, 'data');
  const adminToken = opts.adminToken !== undefined ? opts.adminToken : (process.env.AMPL_ADMIN_TOKEN || '');
  const store = createStore(dataDir);
  const assistantLimiter = createRateLimiter({ limit: 30, windowMs: 60000 });
  const openMode = !adminToken;

  const sendJson = (res, status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' }).end(JSON.stringify(obj));
  };

  function actorFor(req, data) {
    const id = req.headers['x-ampl-actor'];
    return (data.users || []).find((u) => u.id === id) || (data.users || [])[0] || { id: 'U-1', role: 'Admin' };
  }
  function requireAction(res, data, req, action) {
    const actor = actorFor(req, data);
    if (!canRole(actor.role, action)) {
      sendJson(res, 403, { error: `Role ${actor.role} cannot perform ${action}.`, code: 'forbidden' });
      return null;
    }
    return actor;
  }

  // --- import commit core (pure-ish over data object; returns summary) ---
  function commitImport(data, { actor, filename, targetType, recordType, mapping, mode, parsed }) {
    const now = new Date().toISOString();
    const batchId = `IMP-${1000 + (data.imports.length + 1)}`;
    const kind = targetType;
    const existing = data[kind] || (data[kind] = []);
    const created = [], updated = [], skipped = [], errors = [], beforeImages = [];
    const seenKeys = new Set();
    const provenance = {
      sourceFile: filename, batchId, importedAt: now, uploader: actor.id,
      mapping: Object.fromEntries(parsed.headers.map((h, i) => [h, mapping[i] || null])),
    };
    const segOptions = data.schema?.segments || SEGMENTS;

    parsed.rows.forEach((row, idx) => {
      const rowNo = idx + 2; // spreadsheet row (header is row 1)
      const { obj, errors: rowErrors } = transformRow(kind, parsed.headers, row, mapping, data.users);
      // Segment validation against configured list (when provided)
      if (kind === 'leads' && !obj.email && !obj.phone) rowErrors.push('Lead needs at least one contact method (email or phone).');
      // Link resolution for tasks/tickets
      if (kind === 'tasks') {
        if (obj.clientEmail) {
          const c = (data.clients || []).find((x) => String(x.email || '').toLowerCase() === obj.clientEmail.toLowerCase());
          if (c) obj.clientId = c.id; else rowErrors.push(`Linked client email not found: ${obj.clientEmail}`);
          delete obj.clientEmail;
        }
        if (obj.leadEmail) {
          const l = (data.leads || []).find((x) => String(x.email || '').toLowerCase() === obj.leadEmail.toLowerCase());
          if (l) obj.leadId = l.id; else rowErrors.push(`Linked lead email not found: ${obj.leadEmail}`);
          delete obj.leadEmail;
        }
      }
      if (kind === 'tickets' && obj.clientEmail) {
        const c = (data.clients || []).find((x) => String(x.email || '').toLowerCase() === obj.clientEmail.toLowerCase());
        if (c) { obj.clientId = c.id; obj.clientName = obj.clientName || c.name; }
        delete obj.clientEmail;
      }
      if (obj.ownerId === undefined || obj.ownerId === null) obj.ownerId = '';
      // Drop empty strings so per-kind defaults (city, source, segment…) apply.
      for (const k of Object.keys(obj)) if (obj[k] === '' && k !== 'title' && k !== 'subject' && k !== 'name') delete obj[k];
      if (kind === 'leads' && !obj.serviceInterest) obj.serviceInterest = 'general';
      if (rowErrors.length) { errors.push({ row: rowNo, message: rowErrors.join(' ') }); return; }

      // Generic record capture: arbitrary mapped fields
      let recordFields = null;
      if (kind === 'records') {
        recordFields = {};
        parsed.headers.forEach((h, i) => {
          const m = mapping[i];
          if (typeof m === 'string' && m.startsWith('field:')) {
            const key = m.slice(6).replace(/[^a-zA-Z0-9_ -]/g, '').trim().slice(0, 40);
            if (key) recordFields[key] = String(row[i] ?? '').trim();
          }
        });
        if (!obj.title) obj.title = recordFields[Object.keys(recordFields)[0]] || filename;
      }

      const dup = findDuplicate(existing, kind, obj);
      const dupInBatch = dup && seenKeys.has(`${kind}:${dup.id}`);
      if (dup && mode === 'skip') { skipped.push({ row: rowNo, existingId: dup.id }); return; }
      if (dup && mode === 'update') {
        const before = {};
        for (const k of Object.keys(obj)) if (k !== 'title' || kind === 'records') before[k] = dup[k];
        if (kind === 'records') { before.fields = dup.fields; before.tags = dup.tags; }
        beforeImages.push({ kind, id: dup.id, before });
        const patch = { ...obj };
        delete patch.id;
        if (kind === 'records') { dup.fields = { ...(dup.fields || {}), ...recordFields }; dup.tags = obj.tags?.length ? obj.tags : dup.tags; dup.title = obj.title || dup.title; }
        else Object.assign(dup, patch);
        dup.provenance = { ...(dup.provenance || {}), lastImport: provenance };
        dup.updatedAt = now;
        updated.push(dup.id);
        return;
      }
      if (dupInBatch && mode === 'skip') { skipped.push({ row: rowNo, existingId: dup.id }); return; }

      // Create new entity with per-kind defaults
      let rec;
      if (kind === 'leads') {
        rec = { id: nextId(data, 'leads'), stage: 'New Enquiry', createdAt: now, updatedAt: now, name: '', city: 'Mumbai', phone: '', email: '', serviceInterest: 'general', goalType: '', source: 'Website Contact Form', segment: 'Investor — India', ownerId: '', notes: '', ...obj };
      } else if (kind === 'clients') {
        rec = { id: nextId(data, 'clients'), status: 'Onboarding', since: now, phone: '', email: '', city: 'Mumbai', segment: 'Investor — India', goals: [], ownerId: '', consent: { status: 'Not recorded', date: null }, riskProfile: { status: 'Not recorded', date: null }, onboarding: emptyOnboarding(), sourceLeadId: '', ...obj };
      } else if (kind === 'tasks') {
        rec = { id: nextId(data, 'tasks'), type: 'Follow-up', priority: 'Normal', status: 'Open', leadId: '', clientId: '', ownerId: '', notes: '', createdAt: now, ...obj };
      } else if (kind === 'tickets') {
        rec = { id: nextId(data, 'tickets'), category: 'General Query', channel: 'Website Contact Form', priority: 'Normal', status: 'Open', clientId: '', clientName: '', ownerId: '', dueDate: obj.dueDate || now.slice(0, 10), notes: '', createdAt: now, ...obj };
      } else if (kind === 'records') {
        rec = { id: nextId(data, 'records'), type: recordType || 'Imported', title: obj.title, fields: recordFields || {}, tags: obj.tags || [], links: [], status: 'Recorded', ownerId: obj.ownerId || '', createdAt: now, updatedAt: now };
        if (obj.ownerId && obj.ownerId !== '') {
          const resolved = resolveOwnerId(obj.ownerId, data.users);
          rec.ownerId = resolved && resolved !== null ? resolved : '';
        }
      }
      if (rec.ownerId === undefined) rec.ownerId = '';
      rec.provenance = provenance;
      existing.unshift(rec);
      created.push(rec.id);
      seenKeys.add(`${kind}:${rec.id}`);
    });

    const entry = {
      id: batchId, ts: now, uploader: actor.id, filename, format: parsed.format,
      targetType, recordType: recordType || null, mode,
      totalRows: parsed.rows.length, created, updated, skipped, errors,
      beforeImages, mapping: provenance.mapping, status: 'committed', rawFile: null,
    };
    data.imports.unshift(entry);
    store.auditIn(data, actor.id, 'import.commit', `${filename} → ${targetType}: ${created.length} created, ${updated.length} updated, ${skipped.length} skipped, ${errors.length} errors (batch ${batchId})`);
    return entry;
  }

  async function handleApi(req, res, url) {
    const path = url.pathname;
    const data = store.load().data;
    if (path === '/api/health') {
      return sendJson(res, 200, {
        ok: true, authMode: openMode ? 'open-local-dev' : 'token',
        stateVersion: store.load().stateVersion,
        counts: { leads: data.leads.length, clients: data.clients.length, tasks: data.tasks.length, tickets: data.tickets.length, records: (data.records || []).length, imports: (data.imports || []).length },
      });
    }
    if (!openMode) {
      const auth = req.headers.authorization || '';
      if (auth !== `Bearer ${adminToken}`) return sendJson(res, 401, { error: 'Missing or invalid bearer token.', code: 'unauthorized' });
    }

    if (req.method === 'GET' && path === '/api/assistant/prompt') {
      // Shared-brain fetch used by the anna-voice-agent bridge (server-to-server).
      const actor = actorFor(req, data);
      // Audit without bumping stateVersion (a version bump here would force
      // spurious 409 conflicts in connected dashboards).
      store.auditIn(data, actor.id, 'assistant.prompt.fetch', 'Anna bridge fetched shared AMPL OS brain (prompt + context snapshot)');
      store.save();
      return sendJson(res, 200, {
        systemInstruction: buildSystemInstruction(),
        contextSnapshot: contextSnapshot(store.load().data),
        tools: TOOL_CATALOG,
        mode: (process.env.GEMINI_API_KEY && process.env.AMPL_ASSISTANT_LLM !== 'off') ? 'llm' : 'demo-router',
      });
    }
    if (req.method === 'GET' && path === '/api/state') return sendJson(res, 200, store.load());
    if (req.method === 'GET' && path === '/api/schema') return sendJson(res, 200, data.schema || defaultSchema());
    if (req.method === 'GET' && path === '/api/imports') return sendJson(res, 200, { imports: data.imports || [] });

    if (req.method === 'GET' && path === '/api/search') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const type = url.searchParams.get('type') || 'all';
      const page = Math.max(1, Number(url.searchParams.get('page') || 1));
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 50)));
      const sensitiveKeys = new Set((data.schema?.fields || []).filter((f) => f.sensitive).map((f) => f.key));
      const results = [];
      const push = (kind, e, primary, secondary, status) => {
        const hay = [primary, secondary, e.id, e.email, e.city, e.status, e.stage].filter(Boolean).join(' ').toLowerCase();
        if (q && !hay.includes(q)) return;
        results.push({ kind, id: e.id, title: primary, subtitle: secondary || '', status: status || '', ownerId: e.ownerId || '' });
      };
      if (type === 'all' || type === 'leads') for (const e of data.leads) push('leads', e, e.name, `${e.city || ''} · ${e.stage}`, e.stage);
      if (type === 'all' || type === 'clients') for (const e of data.clients) push('clients', e, e.name, `${e.city || ''} · ${e.segment}`, e.status);
      if (type === 'all' || type === 'tasks') for (const e of data.tasks) push('tasks', e, e.title, e.type, e.status);
      if (type === 'all' || type === 'tickets') for (const e of data.tickets) push('tickets', e, e.subject, e.clientName, e.status);
      if (type === 'all' || type === 'records') for (const e of data.records || []) {
        const safeFields = Object.fromEntries(Object.entries(e.fields || {}).filter(([k]) => !sensitiveKeys.has(k)));
        const hay = [e.title, e.type, ...Object.values(safeFields), ...(e.tags || [])].join(' ').toLowerCase();
        if (q && !hay.includes(q)) continue;
        results.push({ kind: 'records', id: e.id, title: e.title, subtitle: e.type, status: e.status || '', ownerId: e.ownerId || '', fields: safeFields, tags: e.tags || [], provenance: e.provenance || null });
      }
      const total = results.length;
      return sendJson(res, 200, { total, page, pages: Math.max(1, Math.ceil(total / limit)), results: results.slice((page - 1) * limit, page * limit) });
    }

    const body = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH'
      ? await readBody(req).then((b) => { try { return b.length ? JSON.parse(b.toString('utf8')) : {}; } catch { const e = new Error('Invalid JSON body.'); e.status = 400; throw e; } })
      : {};

    if (req.method === 'POST' && path === '/api/assistant/chat') {
      const actor = actorFor(req, data);
      if (!assistantLimiter.take(actor.id)) return sendJson(res, 429, { error: 'Too many assistant requests — slow down a moment.', code: 'rate_limited' });
      const llmKey = process.env.AMPL_ASSISTANT_LLM === 'off' ? '' : (process.env.GEMINI_API_KEY || '');
      const llmModel = process.env.AMPL_ASSISTANT_MODEL || 'gemini-2.5-flash';
      if (body.confirm) {
        const err = validatePendingAction(body.action, actor);
        if (err) return sendJson(res, 200, { reply: err, mode: 'demo-router', executed: false, denied: true });
        const payload = body.action.payload;
        const created = store.commit((d) => {
          const rec = { id: nextId(d, 'tasks'), ...payload, createdAt: new Date().toISOString() };
          d.tasks.unshift(rec);
          store.auditIn(d, actor.id, 'assistant.create_task', `Created task ${rec.id}: ${rec.title}`);
          return rec;
        });
        return sendJson(res, 200, { reply: `Task created (${created.id}): “${created.title}”. Due ${String(created.dueDate).slice(0, 10)}; assigned to you.`, mode: 'demo-router', executed: true, entity: { kind: 'tasks', id: created.id } });
      }
      const message = String(body.message || '').trim().slice(0, 2000);
      if (!message) return sendJson(res, 422, { error: 'Message is empty.', code: 'invalid' });
      const intent = routeIntent(message);
      if (intent.tool === 'create_task') {
        const proposal = proposeCreateTask(intent.params, actor);
        if (proposal.error) return sendJson(res, 200, { reply: proposal.error, mode: 'demo-router', denied: true, tool: intent.tool });
        return sendJson(res, 200, { reply: `Proposed action: ${proposal.pendingAction.summary} No change will be made until you confirm.`, mode: 'demo-router', tool: intent.tool, pendingAction: proposal.pendingAction });
      }
      const result = executeReadTool(intent.tool, intent.params, store.load().data);
      const drafted = await draftReply({ systemInstruction: buildSystemInstruction(), userMessage: message, toolText: result.text, apiKey: llmKey, model: llmModel });
      return sendJson(res, 200, { reply: drafted.text, mode: drafted.mode, tool: intent.tool, data: result.data || {} });
    }

    if (req.method === 'PUT' && path === '/api/state') {
      const env = store.load();
      const anyEdit = ['lead.edit', 'client.edit', 'task.edit', 'ticket.edit', 'onboarding.edit', 'settings.edit'];
      const actor = actorFor(req, env.data);
      if (!anyEdit.some((a) => canRole(actor.role, a))) return sendJson(res, 403, { error: `Role ${actor.role} is read-only.`, code: 'forbidden' });
      if (body.baseVersion !== env.stateVersion) return sendJson(res, 409, { error: 'State has changed since you loaded it. Reload before saving.', code: 'conflict', stateVersion: env.stateVersion });
      if (!body.data || !Array.isArray(body.data.leads)) return sendJson(res, 422, { error: 'Invalid state payload.', code: 'invalid' });
      const result = store.commit((d) => {
        const next = normalizeDb(body.data);
        next.records = Array.isArray(next.records) ? next.records : [];
        next.imports = Array.isArray(next.imports) ? next.imports : (d.imports || []);
        next.schema = body.data.schema || d.schema || defaultSchema();
        Object.keys(next).forEach((k) => { d[k] = next[k]; });
        store.auditIn(d, actor.id, 'state.update', 'Full state saved from dashboard');
        return { stateVersion: env.stateVersion + 1 };
      });
      return sendJson(res, 200, { ok: true, stateVersion: result.stateVersion });
    }

    if (req.method === 'POST' && path === '/api/parse') {
      const actor0 = actorFor(req, data);
      if (!canRole(actor0.role, 'lead.edit') && !canRole(actor0.role, 'client.edit')) {
        return sendJson(res, 403, { error: `Role ${actor0.role} cannot import data.`, code: 'forbidden' });
      }
      try {
        const buffer = Buffer.from(String(body.dataBase64 || ''), 'base64');
        const parsed = parseUpload(body.filename || 'upload.csv', buffer);
        return sendJson(res, 200, { format: parsed.format, headers: parsed.headers, rows: parsed.rows, warnings: parsed.warnings || [] });
      } catch (e) {
        return sendJson(res, 422, { error: e.message, code: 'parse_error' });
      }
    }

    if (req.method === 'POST' && path === '/api/import/commit') {
      const kind = body.targetType;
      if (!['leads', 'clients', 'tasks', 'tickets', 'records'].includes(kind)) return sendJson(res, 422, { error: 'Unknown target type.', code: 'invalid' });
      const actor = requireAction(res, data, req, KIND_ACTION[kind]);
      if (!actor) return;
      let parsed;
      try {
        const buffer = Buffer.from(String(body.dataBase64 || ''), 'base64');
        parsed = parseUpload(body.filename || 'upload.csv', buffer);
      } catch (e) { return sendJson(res, 422, { error: e.message, code: 'parse_error' }); }
      const mapping = Array.isArray(body.mapping) ? body.mapping : parsed.headers.map(() => null);
      const entry = store.commit((d) => commitImport(d, {
        actor, filename: body.filename || 'upload', targetType: kind,
        recordType: body.recordType || '', mapping, mode: body.mode === 'update' ? 'update' : 'skip', parsed,
      }));
      // Persist the raw upload separately for retention/audit (best effort).
      try {
        const buffer = Buffer.from(String(body.dataBase64 || ''), 'base64');
        const uploadsDir = join(dataDir, 'uploads');
        await mkdir(uploadsDir, { recursive: true });
        const storedName = `${entry.id}-${sanitizeName(body.filename || 'upload')}`;
        await writeFile(join(uploadsDir, storedName), buffer);
        const retentionDays = Number(data.schema?.retentionDays || 365);
        store.commit((d) => {
          const e2 = d.imports.find((x) => x.id === entry.id);
          if (e2) e2.rawFile = { storedName, bytes: buffer.length, sha256: sha256(buffer), retentionUntil: new Date(Date.now() + retentionDays * 86400000).toISOString() };
        });
      } catch { /* raw retention is best-effort in local dev; provenance remains in the batch record */ }
      const fresh = (data.imports || []).find((x) => x.id === entry.id) || entry;
      return sendJson(res, 200, {
        batchId: entry.id, created: entry.created.length, updated: entry.updated.length,
        skipped: entry.skipped.length, errors: entry.errors, rawFile: fresh.rawFile || null,
      });
    }

    const rollbackMatch = /^\/api\/imports\/([\w-]+)\/rollback$/.exec(path);
    if (req.method === 'POST' && rollbackMatch) {
      const actor = requireAction(res, data, req, 'settings.edit');
      if (!actor) return;
      const id = rollbackMatch[1];
      const result = store.commit((d) => {
        const entry = (d.imports || []).find((x) => x.id === id);
        if (!entry) return { status: 404, body: { error: 'Import batch not found.' } };
        if (entry.status === 'rolled-back') return { status: 409, body: { error: 'Batch already rolled back.' } };
        let removed = 0, restored = 0;
        for (const recId of entry.created) {
          const coll = d[entry.targetType];
          const i = (coll || []).findIndex((x) => x.id === recId);
          if (i >= 0) { coll.splice(i, 1); removed++; }
        }
        for (const img of entry.beforeImages || []) {
          const rec = (d[img.kind] || []).find((x) => x.id === img.id);
          if (rec) { Object.assign(rec, img.before); restored++; }
        }
        entry.status = 'rolled-back';
        entry.rolledBackAt = new Date().toISOString();
        store.auditIn(d, actor.id, 'import.rollback', `${id}: removed ${removed} created, restored ${restored} updated`);
        return { status: 200, body: { ok: true, removed, restored } };
      });
      return sendJson(res, result.status, result.body);
    }

    if (req.method === 'PUT' && path === '/api/schema') {
      const actor = requireAction(res, data, req, 'settings.edit');
      if (!actor) return;
      const schema = body.schema || {};
      const fieldKeys = new Set();
      for (const f of schema.fields || []) {
        if (!f.key || !f.label || fieldKeys.has(f.key)) return sendJson(res, 422, { error: `Invalid custom field: ${JSON.stringify(f)}`, code: 'invalid' });
        fieldKeys.add(f.key);
      }
      store.commit((d) => {
        d.schema = { ...defaultSchema(), ...schema };
        store.auditIn(d, actor.id, 'schema.update', `Configuration updated (${(schema.fields || []).length} custom fields)`);
      });
      return sendJson(res, 200, { ok: true, schema: data.schema });
    }

    if (req.method === 'GET' && path === '/api/backup') {
      const actor = requireAction(res, data, req, 'settings.edit');
      if (!actor) return;
      return sendJson(res, 200, store.load());
    }
    if (req.method === 'POST' && path === '/api/restore') {
      const actor = requireAction(res, data, req, 'settings.edit');
      if (!actor) return;
      if (!body.data || !Array.isArray(body.data.leads)) return sendJson(res, 422, { error: 'Invalid backup payload.', code: 'invalid' });
      store.commit((d) => {
        const next = normalizeDb(body.data);
        next.records = Array.isArray(next.records) ? next.records : [];
        next.imports = Array.isArray(next.imports) ? next.imports : [];
        next.schema = body.data.schema || defaultSchema();
        Object.keys(d).forEach((k) => delete d[k]);
        Object.assign(d, next);
        store.auditIn(d, actor.id, 'system.restore', 'State restored from backup file');
      });
      return sendJson(res, 200, { ok: true, stateVersion: store.load().stateVersion });
    }
    if (req.method === 'POST' && path === '/api/reset') {
      const actor = requireAction(res, data, req, 'settings.edit');
      if (!actor) return;
      store.commit((d) => {
        const fresh = normalizeDb(seedDb());
        fresh.records = []; fresh.imports = []; fresh.schema = defaultSchema();
        Object.keys(d).forEach((k) => delete d[k]);
        Object.assign(d, fresh);
        store.auditIn(d, actor.id, 'system.reset', 'Demo data reseeded');
      });
      return sendJson(res, 200, { ok: true, stateVersion: store.load().stateVersion });
    }
    if (req.method === 'POST' && path === '/api/uploads/purge') {
      const actor = requireAction(res, data, req, 'settings.edit');
      if (!actor) return;
      const cutoff = Date.now();
      let purged = 0;
      store.commit((d) => {
        for (const imp of d.imports || []) {
          if (imp.rawFile && imp.rawFile.retentionUntil && Date.parse(imp.rawFile.retentionUntil) < cutoff) {
            imp.rawFile = { ...imp.rawFile, purged: true };
            purged++;
          }
        }
        store.auditIn(d, actor.id, 'uploads.purge', `${purged} raw upload(s) past retention purged (metadata retained)`);
      });
      return sendJson(res, 200, { ok: true, purged });
    }

    const entityMatch = /^\/api\/entities\/(\w+)\/([\w-]+)$/.exec(path);
    if (entityMatch && (req.method === 'PATCH' || req.method === 'DELETE')) {
      const kind = entityMatch[1];
      const id = entityMatch[2];
      if (!KIND_ACTION[kind] && kind !== 'records') return sendJson(res, 404, { error: 'Unknown entity kind.' });
      const actor = requireAction(res, data, req, KIND_ACTION[kind] || 'client.edit');
      if (!actor) return;
      const result = store.commit((d) => {
        const coll = d[kind] || [];
        const idx = coll.findIndex((x) => x.id === id);
        if (idx < 0) return { status: 404, body: { error: 'Record not found.' } };
        if (req.method === 'DELETE') {
          if (kind !== 'records') return { status: 403, body: { error: 'Only generic records can be deleted here; archive typed entities instead.' } };
          coll.splice(idx, 1);
          store.auditIn(d, actor.id, 'entity.delete', `record ${id} deleted`);
          return { status: 200, body: { ok: true } };
        }
        const patch = { ...(body.patch || {}) };
        delete patch.id;
        const rec = coll[idx];
        if (Array.isArray(patch.tagsAdd)) {
          rec.tags = [...new Set([...(rec.tags || []), ...patch.tagsAdd.map((t) => String(t).trim()).filter(Boolean)])];
          delete patch.tagsAdd;
        }
        Object.assign(rec, patch);
        rec.updatedAt = new Date().toISOString();
        store.auditIn(d, actor.id, 'entity.patch', `${kind}/${id} updated`);
        return { status: 200, body: { ok: true, entity: rec } };
      });
      return sendJson(res, result.status, result.body);
    }

    if (req.method === 'POST' && path === '/api/entities/records') {
      const actor = requireAction(res, data, req, 'client.edit');
      if (!actor) return;
      const rec = store.commit((d) => {
        const entity = {
          id: nextId(d, 'records'), type: String(body.type || 'General').slice(0, 40),
          title: String(body.title || 'Untitled').slice(0, 200), fields: body.fields || {},
          tags: body.tags || [], links: body.links || [], status: body.status || 'Recorded',
          ownerId: body.ownerId || '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), provenance: null,
        };
        d.records.unshift(entity);
        store.auditIn(d, actor.id, 'entity.create', `record ${entity.id} (${entity.type}) created`);
        return entity;
      });
      return sendJson(res, 200, { ok: true, entity: rec });
    }

    return sendJson(res, 404, { error: 'Unknown API route.', code: 'not_found' });
  }

  return httpCreateServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url).catch((e) => {
          if (e.status) sendJson(res, e.status, { error: e.message, code: 'bad_request' });
          else throw e;
        });
        return;
      }
      let path = decodeURIComponent(url.pathname);
      if (path === '/') path = '/index.html';
      const filePath = normalize(join(ROOT, path));
      if (!isPathInsideRoot(ROOT, filePath) || path.split('/').some((s) => s.startsWith('.'))) {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
        return;
      }
      const body = await readFile(filePath);
      res.writeHead(200, {
        'Content-Type': TYPES[extname(filePath)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-cache',
      }).end(body);
    } catch (e) {
      if (e && e.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      } else {
        console.error(e);
        if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error.', code: 'internal' });
      }
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const port = Number(process.env.PORT || 4317);
  const host = process.env.HOST || '127.0.0.1';
  const server = createServer();
  server.listen(port, host, () => {
    const tokenSet = Boolean(process.env.AMPL_ADMIN_TOKEN);
    console.log(`AMPL Capital Dashboard (local dev) → http://${host}:${port}/`);
    console.log(tokenSet
      ? 'Auth: bearer token required for API (AMPL_ADMIN_TOKEN set).'
      : 'Auth: OPEN LOCAL-DEV MODE (no AMPL_ADMIN_TOKEN set) — do not expose beyond loopback.');
    console.log(`Data store: ${join(PROJECT, 'data', 'store.json')}`);
  });
}

