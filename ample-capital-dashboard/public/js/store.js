// Data layer for the dashboard.
//
// Primary path: the local API server (server.js) with a persistent JSON
// store — GET/PUT /api/state with optimistic-concurrency versioning, plus
// dedicated endpoints for import/search/config/backup (see app.js ctx.api).
// Fallback: if the API is unreachable (e.g. the SPA hosted statically), the
// app degrades to browser localStorage with the same seeded demo data and
// says so. Neither mode is production security — see docs/PRODUCTION_PLAN.md.
import { seedDb } from './seed.js';
import { normalizeDb } from './logic.js';

const KEY = 'ample-capital-dashboard:v2';
const SESSION_KEY = 'ample-capital-dashboard:session:v2';

let actorId = 'U-1';
let stateVersion = null;
let serverMode = false;
export const setActor = (id) => { actorId = id; };
export const isServerMode = () => serverMode;

const authHeaders = () => ({ 'x-ampl-actor': actorId });

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status; err.code = data.code; err.payload = data;
    throw err;
  }
  return data;
}

// --- state load/save -----------------------------------------------------------
function loadLocal() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 2 && Array.isArray(parsed.leads)) {
        const db = normalizeDb(parsed);
        db.records = Array.isArray(db.records) ? db.records : [];
        db.imports = Array.isArray(db.imports) ? db.imports : [];
        db.schema = db.schema && typeof db.schema === 'object' ? db.schema : {};
        return db;
      }
    }
  } catch { /* fall through to seed */ }
  const db = seedDb();
  saveLocal(db);
  return db;
}

function saveLocal(db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { return false; }
}

export async function loadDb() {
  try {
    const env = await api('/api/state');
    serverMode = true;
    stateVersion = env.stateVersion;
    return env.data;
  } catch {
    serverMode = false;
    return loadLocal();
  }
}

// Persist the whole in-memory state. Returns {ok} | {conflict:true} | {ok:false, local:true}
export async function putState(db) {
  if (serverMode) {
    try {
      const res = await api('/api/state', {
        method: 'PUT',
        body: JSON.stringify({ baseVersion: stateVersion, data: db }),
      });
      stateVersion = res.stateVersion;
      return { ok: true };
    } catch (e) {
      if (e.status === 409) return { conflict: true };
      // Server went away mid-session: fall back to local storage loudly.
      serverMode = false;
      const okLocal = saveLocal(db);
      return { ok: okLocal, local: true };
    }
  }
  return { ok: saveLocal(db), local: true };
}

export async function resetRemote() {
  if (serverMode) {
    await api('/api/reset', { method: 'POST', body: '{}' });
    return loadDb();
  }
  const db = seedDb();
  saveLocal(db);
  return db;
}

// Backwards-compatible sync local save (fallback path only).
export function saveDb(db) { return saveLocal(db); }

export function loadSession() {
  try { return localStorage.getItem(SESSION_KEY) || 'U-1'; } catch { return 'U-1'; }
}
export function saveSession(userId) {
  try { localStorage.setItem(SESSION_KEY, userId); } catch { /* noop */ }
}

export function audit(db, actorIdValue, action, detail) {
  db.audit = Array.isArray(db.audit) ? db.audit : [];
  db.audit.unshift({ ts: new Date().toISOString(), actor: actorIdValue, action, detail });
  if (db.audit.length > 500) db.audit.length = 500;
}

export const nextId = (db, kind) => {
  const prefix = { lead: 'L', client: 'C', task: 'T', ticket: 'S', engagement: 'E', record: 'R' }[kind];
  const n = db.counters[kind]++;
  return `${prefix}-${n}`;
};

// --- API surface used by views (ctx.api) --------------------------------------
export const apiClient = {
  parseFile: (filename, dataBase64) => api('/api/parse', { method: 'POST', body: JSON.stringify({ filename, dataBase64 }) }),
  commitImport: (payload) => api('/api/import/commit', { method: 'POST', body: JSON.stringify(payload) }),
  listImports: async () => {
    if (!serverMode) return { imports: [] };
    return api('/api/imports');
  },
  rollbackImport: (id) => api(`/api/imports/${id}/rollback`, { method: 'POST', body: '{}' }),
  searchAll: (q, type, page = 1, limit = 50) => api(`/api/search?q=${encodeURIComponent(q)}&type=${type}&page=${page}&limit=${limit}`),
  patchEntity: (kind, id, patch) => api(`/api/entities/${kind}/${id}`, { method: 'PATCH', body: JSON.stringify({ patch }) }),
  deleteEntity: (kind, id) => api(`/api/entities/${kind}/${id}`, { method: 'DELETE' }),
  createRecord: (body) => api('/api/entities/records', { method: 'POST', body: JSON.stringify(body) }),
  getSchema: async () => {
    if (!serverMode) return { fields: [], retentionDays: 365, workflows: [] };
    return api('/api/schema');
  },
  putSchema: (schema) => api('/api/schema', { method: 'PUT', body: JSON.stringify({ schema }) }),
  backup: () => api('/api/backup'),
  restore: (envelope) => api('/api/restore', { method: 'POST', body: JSON.stringify(envelope) }),
  purgeUploads: () => api('/api/uploads/purge', { method: 'POST', body: '{}' }),
  health: () => api('/api/health'),
  chat: (payload) => api('/api/assistant/chat', { method: 'POST', body: JSON.stringify(payload) }),
};
