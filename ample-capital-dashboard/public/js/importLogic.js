// Pure import helpers shared by the browser Import Centre (preview/mapping)
// and the server API (authoritative validation + commit). Keep DOM-free and
// side-effect-free; unit-tested in test/importLogic.test.js.
import {
  SERVICES, GOAL_TYPES, LEAD_SOURCES, SEGMENTS, TASK_PRIORITIES, TASK_STATUSES,
  TICKET_CATEGORIES, TICKET_STATUSES, isEmail, isPhone,
} from './logic.js';

// Target field definitions per importable entity kind. `aliases` drive
// header auto-mapping; `kind` drives validation/coercion server-side.
export const TARGET_FIELDS = {
  leads: [
    { key: 'name', label: 'Full name', required: true, kind: 'string', aliases: ['name', 'full name', 'customer', 'contact name', 'lead name'] },
    { key: 'email', label: 'Email', kind: 'email', aliases: ['email', 'e-mail', 'email address', 'mail'] },
    { key: 'phone', label: 'Phone', kind: 'phone', aliases: ['phone', 'mobile', 'phone number', 'contact number', 'telephone'] },
    { key: 'city', label: 'City', kind: 'string', aliases: ['city', 'location', 'town'] },
    { key: 'serviceInterest', label: 'Service interest', kind: 'service', aliases: ['service', 'service interest', 'product', 'division', 'interested in'] },
    { key: 'goalType', label: 'Goal', kind: 'select', options: GOAL_TYPES, aliases: ['goal', 'goal type', 'objective'] },
    { key: 'source', label: 'Source', kind: 'select', options: LEAD_SOURCES, aliases: ['source', 'lead source', 'origin'] },
    { key: 'segment', label: 'Segment', kind: 'string', aliases: ['segment', 'customer type', 'type'] },
    { key: 'ownerId', label: 'Owner (user ID or name)', kind: 'owner', aliases: ['owner', 'assigned to', 'advisor', 'assignee'] },
    { key: 'notes', label: 'Notes', kind: 'string', aliases: ['notes', 'remarks', 'comments', 'message'] },
  ],
  clients: [
    { key: 'name', label: 'Full name', required: true, kind: 'string', aliases: ['name', 'full name', 'customer', 'client name'] },
    { key: 'email', label: 'Email', kind: 'email', aliases: ['email', 'e-mail', 'email address'] },
    { key: 'phone', label: 'Phone', kind: 'phone', aliases: ['phone', 'mobile', 'phone number'] },
    { key: 'city', label: 'City', kind: 'string', aliases: ['city', 'location'] },
    { key: 'segment', label: 'Segment', kind: 'string', aliases: ['segment', 'customer type', 'type'] },
    { key: 'goalType', label: 'Primary goal', kind: 'select', options: GOAL_TYPES, aliases: ['goal', 'primary goal', 'objective'] },
    { key: 'ownerId', label: 'Owner (user ID or name)', kind: 'owner', aliases: ['owner', 'advisor', 'assigned to'] },
  ],
  tasks: [
    { key: 'title', label: 'Title', required: true, kind: 'string', aliases: ['title', 'task', 'subject', 'task title'] },
    { key: 'type', label: 'Type', kind: 'string', aliases: ['type', 'task type'] },
    { key: 'priority', label: 'Priority', kind: 'select', options: TASK_PRIORITIES, aliases: ['priority'] },
    { key: 'status', label: 'Status', kind: 'select', options: TASK_STATUSES, aliases: ['status', 'state'] },
    { key: 'dueDate', label: 'Due date', required: true, kind: 'date', aliases: ['due', 'due date', 'deadline', 'date'] },
    { key: 'ownerId', label: 'Owner (user ID or name)', kind: 'owner', aliases: ['owner', 'assigned to', 'assignee'] },
    { key: 'clientEmail', label: 'Linked client email', kind: 'string', aliases: ['client email', 'client', 'customer email'] },
    { key: 'leadEmail', label: 'Linked lead email', kind: 'string', aliases: ['lead email', 'lead'] },
    { key: 'notes', label: 'Notes', kind: 'string', aliases: ['notes', 'remarks', 'description'] },
  ],
  tickets: [
    { key: 'subject', label: 'Subject', required: true, kind: 'string', aliases: ['subject', 'title', 'issue', 'request'] },
    { key: 'category', label: 'Category', kind: 'select', options: TICKET_CATEGORIES, aliases: ['category', 'type'] },
    { key: 'channel', label: 'Channel', kind: 'string', aliases: ['channel', 'source', 'via'] },
    { key: 'priority', label: 'Priority', kind: 'select', options: TASK_PRIORITIES, aliases: ['priority'] },
    { key: 'status', label: 'Status', kind: 'select', options: TICKET_STATUSES, aliases: ['status', 'state'] },
    { key: 'dueDate', label: 'Due date', kind: 'date', aliases: ['due', 'due date', 'deadline'] },
    { key: 'clientName', label: 'Client name', kind: 'string', aliases: ['client', 'client name', 'customer'] },
    { key: 'clientEmail', label: 'Client email', kind: 'string', aliases: ['client email', 'customer email'] },
    { key: 'notes', label: 'Notes', kind: 'string', aliases: ['notes', 'remarks', 'description'] },
  ],
  records: [
    { key: 'title', label: 'Title', kind: 'string', aliases: ['title', 'name', 'record', 'subject'] },
    { key: 'tags', label: 'Tags (semicolon separated)', kind: 'string', aliases: ['tags', 'tag', 'labels'] },
  ],
};

const normHeader = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').trim().replace(/\s+/g, ' ');

// Suggest a target field for each uploaded column header.
// match quality: exact alias/key/label > substring either way.
export function autoMap(headers, kind) {
  const fields = TARGET_FIELDS[kind] || [];
  const byNorm = new Map();
  for (const f of fields) {
    byNorm.set(normHeader(f.key), f.key);
    byNorm.set(normHeader(f.label), f.key);
    for (const a of f.aliases || []) byNorm.set(normHeader(a), f.key);
  }
  const used = new Set();
  return headers.map((h) => {
    const n = normHeader(h);
    let hit = byNorm.get(n);
    if (!hit) {
      const nTokens = n.split(' ').filter(Boolean).length;
      for (const [alias, key] of byNorm) {
        if (!alias || n.length < 3) continue;
        const aTokens = alias.split(' ').filter(Boolean).length;
        // Substring match only when word counts are within 1 — prevents
        // "Random Notes Col" from matching the single-word alias "notes".
        if (Math.abs(nTokens - aTokens) <= 1 && (n.includes(alias) || alias.includes(n))) { hit = key; break; }
      }
    }
    if (hit && used.has(hit)) hit = null; // one column per target field
    if (hit) used.add(hit);
    return hit || null;
  });
}

export const digitsPhone = (v) => String(v || '').replace(/\D/g, '');

// Natural (dedupe) key per entity kind. Records are never auto-deduped.
export function naturalKey(kind, obj) {
  if (!obj) return null;
  if (kind === 'leads' || kind === 'clients') {
    const email = String(obj.email || '').trim().toLowerCase();
    const phone = digitsPhone(obj.phone);
    if (email) return `email:${email}`;
    if (phone.length >= 7) return `phone:${phone}`;
    return null;
  }
  if (kind === 'tasks') return obj.title ? `title:${String(obj.title).trim().toLowerCase()}` : null;
  if (kind === 'tickets') return obj.subject ? `subject:${String(obj.subject).trim().toLowerCase()}` : null;
  return null;
}
export function findDuplicate(existing, kind, obj) {
  const key = naturalKey(kind, obj);
  if (!key) return null;
  return (existing || []).find((e) => naturalKey(kind, e) === key) || null;
}

// Validate one mapped raw value against its field definition.
// Returns an error string or null. Dates: ISO, dd/mm/yyyy, or Date-parseable.
export function normalizeDateValue(v) {
  const s = String(v || '').trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  if (dmy) return `${dmy[3]}-${String(dmy[2]).padStart(2, '0')}-${String(dmy[1]).padStart(2, '0')}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function validateFieldValue(field, raw) {
  const v = String(raw ?? '').trim();
  if (field.required && !v) return `${field.label} is required.`;
  if (!v) return null;
  switch (field.kind) {
    case 'email': return isEmail(v) ? null : 'Invalid email.';
    case 'phone': return isPhone(v) ? null : 'Invalid phone (10-digit Indian mobile).';
    case 'date': return normalizeDateValue(v) ? null : 'Invalid date (use YYYY-MM-DD or DD/MM/YYYY).';
    case 'service': {
      const ok = SERVICES.some((s) => s.id === v || s.name.toLowerCase() === v.toLowerCase()) || v.toLowerCase() === 'general';
      return ok ? null : `Unknown service “${v}”.`;
    }
    case 'select': {
      const ok = (field.options || []).some((o) => o.toLowerCase() === v.toLowerCase());
      return ok ? null : `Value “${v}” is not one of: ${(field.options || []).join(', ')}.`;
    }
    default: return null;
  }
}

export const resolveServiceId = (v) => {
  const s = String(v || '').trim();
  if (!s || s.toLowerCase() === 'general') return 'general';
  const hit = SERVICES.find((x) => x.id === s || x.name.toLowerCase() === s.toLowerCase());
  return hit ? hit.id : null;
};

export const resolveOwnerId = (v, users) => {
  const s = String(v || '').trim();
  if (!s) return '';
  if ((users || []).some((u) => u.id === s)) return s;
  const hit = (users || []).find((u) => u.name.replace(' (Demo)', '').toLowerCase() === s.toLowerCase());
  return hit ? hit.id : null; // null = unresolved (validation error)
};

// Build a candidate entity object from a raw row + mapping (headerIndex->fieldKey).
// Returns {obj, errors:[string]}. Unknown/unmapped columns are ignored here;
// the commit layer decides record-field capture for generic records.
export function transformRow(kind, headers, row, mapping, users) {
  const fields = TARGET_FIELDS[kind] || [];
  const byKey = Object.fromEntries(fields.map((f) => [f.key, f]));
  const raw = {};
  headers.forEach((h, i) => {
    const fk = mapping[i];
    if (fk && byKey[fk]) raw[fk] = String(row[i] ?? '').trim();
  });
  const errors = [];
  for (const f of fields) {
    const err = validateFieldValue(f, raw[f.key] ?? '');
    if (err) errors.push(err);
  }
  const obj = { ...raw };
  if (kind === 'leads' || kind === 'clients') {
    if (raw.ownerId !== undefined && raw.ownerId !== '') {
      const resolved = resolveOwnerId(raw.ownerId, users);
      if (resolved === null) errors.push(`Owner “${raw.ownerId}” does not match a known user.`);
      else obj.ownerId = resolved;
    }
  }
  if (kind === 'leads' && raw.serviceInterest) obj.serviceInterest = resolveServiceId(raw.serviceInterest) || raw.serviceInterest;
  if (kind === 'clients' && raw.goalType) { obj.goals = raw.goalType ? [raw.goalType] : []; delete obj.goalType; }
  if ((kind === 'tasks' || kind === 'tickets') && raw.dueDate) obj.dueDate = normalizeDateValue(raw.dueDate) || raw.dueDate;
  if (kind === 'records') {
    obj.title = raw.title || '';
    obj.tags = raw.tags ? raw.tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean) : [];
  }
  return { obj, errors };
}
