// Server-side persistent store (local development architecture).
// One JSON file (data/store.json) behind an envelope with an optimistic-
// concurrency counter. Atomic writes via tmp-file + rename. This replaces the
// prototype's browser-localStorage persistence for real operations; the
// browser keeps an in-memory copy and a localStorage fallback only when this
// API is unreachable (e.g. the SPA hosted statically). Production must swap
// this file store for a real database — see docs/PRODUCTION_PLAN.md.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { seedDb } from '../public/js/seed.js';
import { normalizeDb } from '../public/js/logic.js';

export const SCHEMA_VERSION = 2;

export function defaultSchema() {
  return {
    fields: [],          // custom fields: {key,label,type,entity,required,sensitive,options?}
    ticketCategories: null, // null = code defaults; arrays override
    segments: null,
    leadStages: null,
    recordTypes: [],
    workflows: [
      { id: 'WF-1', name: 'Template: Enquiry → Discovery → Plan → Onboarding', entity: 'leads', stages: ['New Enquiry', 'Contacted', 'Discovery Meeting', 'Plan Shared', 'Onboarding', 'Converted'], slaDays: 5, note: 'Demo template — configure to AMPL’s confirmed process.' },
      { id: 'WF-2', name: 'Template: Support triage', entity: 'tickets', stages: ['Open', 'In Progress', 'Waiting on Client', 'Resolved'], slaDays: 2, note: 'Demo template — configure categories/SLAs with the owner.' },
    ],
    retentionDays: 365,
  };
}

function withDefaults(data) {
  if (!Array.isArray(data.records)) data.records = [];
  if (!Array.isArray(data.imports)) data.imports = [];
  if (!data.schema || typeof data.schema !== 'object') data.schema = defaultSchema();
  for (const k of Object.keys(defaultSchema())) {
    if (!(k in data.schema)) data.schema[k] = defaultSchema()[k];
  }
  return data;
}

export function createStore(dataDir) {
  const file = join(dataDir, 'store.json');
  let envelope = null;

  function load() {
    if (envelope) return envelope;
    mkdirSync(dataDir, { recursive: true });
    if (existsSync(file)) {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      if (parsed && parsed.schemaVersion === SCHEMA_VERSION && parsed.data) {
        envelope = { schemaVersion: SCHEMA_VERSION, stateVersion: parsed.stateVersion || 1, data: withDefaults(normalizeDb(parsed.data)) };
        return envelope;
      }
    }
    envelope = { schemaVersion: SCHEMA_VERSION, stateVersion: 1, data: withDefaults(normalizeDb(seedDb())) };
    save();
    return envelope;
  }

  function save() {
    mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(envelope, null, 2));
    renameSync(tmp, file);
  }

  // Mutate then persist + bump the optimistic-concurrency version.
  function commit(mutator) {
    load();
    const result = mutator(envelope.data);
    envelope.stateVersion += 1;
    save();
    return result;
  }

  function auditIn(data, actorId, action, detail) {
    if (!Array.isArray(data.audit)) data.audit = [];
    data.audit.unshift({ ts: new Date().toISOString(), actor: actorId, action, detail: String(detail).slice(0, 300) });
    if (data.audit.length > 2000) data.audit.length = 2000;
  }

  return { load, save, commit, auditIn, file, dataDir };
}
