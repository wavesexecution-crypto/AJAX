// Pure business logic for the AMPL Capital dashboard.
// No DOM access here — every function is unit-tested in test/logic.test.js
// and reused by the UI. Keep it that way.
// NOTE: an earlier build mistakenly sourced amplecapital.in (a different,
// unrelated Udaipur firm); all of that branding/content has been discarded
// and replaced with the authoritative https://amplcapital.com/ (AMPL Capital).

// ---------------------------------------------------------------------------
// Verified taxonomy (from https://amplcapital.com — see docs/BUSINESS_RESEARCH.md)
// ---------------------------------------------------------------------------
export const SERVICES = [
  { id: 'nbfc', name: 'NBFC (Non-Bank Financing Services)', route: '#/nbfc', blurb: 'Your trusted credit partner — SME lending and short-term bridge finance alongside corporate advisory.' },
  { id: 'asset-management', name: 'Asset Management', route: '#/asset-management', blurb: 'Customised portfolios across asset classes under PMS and AIF structures (Invicto Cat II, Validus Cat III).' },
  { id: 'wealth-management', name: 'Wealth Management', route: '#/wealth-management', blurb: 'Loans, investments and insurance under one unified, goal-based plan — tracked on the AMPL Wealth app.' },
  { id: 'investment-banking', name: 'Investment Banking', route: '#/investmentbanking', blurb: 'A holistic partner to businesses: capital raising, debt syndication & restructuring, private equity and M&A.' },
  { id: 'capital-advisors', name: 'AMPL Capital Advisors', route: '#/other-businesses', blurb: 'Strategic advisory for growth, capital solutions and transactions; property advisory (RERA-registered).' },
];
export const serviceName = (id) => SERVICES.find((s) => s.id === id)?.name || id;

// Goal labels mentioned in AMPL's published wealth copy (home, child's
// education, retirement) plus generic business goals — proposed taxonomy.
export const GOAL_TYPES = [
  'Home Purchase', 'Child Education', 'Retirement', 'Business Growth',
  'Wealth Creation', 'Protection Cover', 'Custom Goal',
];

// Proposed lead sources; "Website Contact Form", "Phone" and "WhatsApp"
// are confirmed contact paths on amplcapital.com.
export const LEAD_SOURCES = ['Website Contact Form', 'Phone', 'WhatsApp', 'Referral', 'Blog / Media', 'Other'];

// Proposed segment taxonomy, inferred from AMPL's published copy
// (entrepreneurs/SMEs, corporates, HNIs/family offices, India + UK clients).
export const SEGMENTS = ['Entrepreneur / SME', 'Corporate', 'HNI / Family Office', 'Investor — India', 'Investor — UK / Cross-Border', 'Professional', 'Young Investor'];

// ---------------------------------------------------------------------------
// Pipeline model (proposed workflow — see PRODUCT_ARCHITECTURE.md)
// ---------------------------------------------------------------------------
export const LEAD_STAGES = ['New Enquiry', 'Contacted', 'Discovery Meeting', 'Plan Shared', 'Onboarding', 'Converted', 'On Hold', 'Lost'];
export const ACTIVE_STAGES = LEAD_STAGES.filter((s) => !['Converted', 'On Hold', 'Lost'].includes(s));

// Forward happy-path plus exits. Backward moves allowed except from terminal.
const TRANSITIONS = {
  'New Enquiry': ['Contacted', 'On Hold', 'Lost'],
  'Contacted': ['Discovery Meeting', 'On Hold', 'Lost', 'New Enquiry'],
  'Discovery Meeting': ['Plan Shared', 'On Hold', 'Lost', 'Contacted'],
  'Plan Shared': ['Onboarding', 'On Hold', 'Lost', 'Discovery Meeting'],
  'Onboarding': ['Converted', 'On Hold', 'Lost', 'Plan Shared'],
  'Converted': ['On Hold'],
  'On Hold': ['New Enquiry', 'Contacted', 'Discovery Meeting', 'Plan Shared', 'Onboarding', 'Lost'],
  'Lost': ['New Enquiry'],
};
export const canTransition = (from, to) => from !== to && (TRANSITIONS[from] || []).includes(to);

// Priority / status vocabularies
export const TASK_PRIORITIES = ['Low', 'Normal', 'High'];
export const TASK_STATUSES = ['Open', 'In Progress', 'Done', 'Cancelled'];
export const TICKET_STATUSES = ['Open', 'In Progress', 'Waiting on Client', 'Resolved', 'Closed'];
export const TICKET_CATEGORIES = ['Portfolio / App Help', 'Statement Guidance', 'Loan Enquiry', 'Plan Review Request', 'General Query'];
export const ENGAGEMENT_STATUSES = ['Discovery', 'Plan in progress', 'Under review', 'Recorded externally'];

// Proposed onboarding checklist — STATUS ONLY. The dashboard never stores
// PAN/Aadhaar numbers, bank details, or document copies; verification
// happens in the firm's existing external systems.
export const ONBOARDING_STEPS = [
  { key: 'acknowledged', label: 'Enquiry acknowledged' },
  { key: 'discovery', label: 'Discovery meeting completed' },
  { key: 'goals', label: 'Goals documented' },
  { key: 'risk-profile', label: 'Risk profile recorded' },
  { key: 'consent', label: 'Communication consent recorded' },
  { key: 'external-verified', label: 'KYC / documents verified in external system' },
  { key: 'plan-shared', label: 'Plan shared with client' },
  { key: 'first-review', label: 'First review scheduled' },
];

// ---------------------------------------------------------------------------
// Roles & permissions (proposed RBAC — enforced in UI; server enforcement
// required before any production use)
// ---------------------------------------------------------------------------
export const ROLES = {
  Admin:      { can: ['lead.edit', 'lead.convert', 'client.edit', 'task.edit', 'ticket.edit', 'engagement.edit', 'onboarding.edit', 'team.view', 'settings.edit', 'data.wipe', 'export'] },
  Advisor:    { can: ['lead.edit', 'lead.convert', 'client.edit', 'task.edit', 'ticket.edit', 'engagement.edit', 'onboarding.edit', 'export'] },
  Operations: { can: ['lead.edit', 'task.edit', 'ticket.edit', 'onboarding.edit'] },
  Viewer:     { can: ['export'] },
};
export const can = (role, action) => Boolean(ROLES[role]?.can.includes(action));

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const isEmail = (v) => EMAIL_RE.test(String(v || '').trim());
// Accepts Indian mobile formats; demo data uses masked/fictional numbers.
export const isPhone = (v) => /^(\+91)?[6-9]\d{9}$/.test(String(v || '').replace(/[\s-]/g, ''));

export function validateLead(input, { existingPhone = null } = {}) {
  const errors = {};
  if (!String(input.name || '').trim()) errors.name = 'Name is required.';
  if (input.email && !isEmail(input.email)) errors.email = 'Enter a valid email address.';
  // An unchanged stored phone (e.g. a masked demo number) is not re-validated:
  // editing unrelated fields must not force fixing legacy/masked data.
  if (input.phone && input.phone !== existingPhone && !isPhone(input.phone)) errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  if (!input.phone && !input.email) errors.contact = 'Add at least one contact method (phone or email).';
  if (input.serviceInterest && input.serviceInterest !== 'general' && !SERVICES.some((s) => s.id === input.serviceInterest)) {
    errors.serviceInterest = 'Choose one of AMPL’s published services, or “Not sure yet”.';
  }
  if (input.source && !LEAD_SOURCES.includes(input.source)) errors.source = 'Pick a source from the list.';
  return errors;
}

export function validateTask(input) {
  const errors = {};
  if (!String(input.title || '').trim()) errors.title = 'Task title is required.';
  if (!input.dueDate) errors.dueDate = 'Pick a due date.';
  if (input.dueDate && Number.isNaN(Date.parse(input.dueDate))) errors.dueDate = 'Due date is invalid.';
  return errors;
}

export function validateTicket(input) {
  const errors = {};
  if (!String(input.subject || '').trim()) errors.subject = 'Subject is required.';
  if (!TICKET_CATEGORIES.includes(input.category)) errors.category = 'Choose a category.';
  return errors;
}

// Moving a lead to Lost requires a reason; Converted requires an owner.
export function validateStageMove(lead, toStage, note) {
  const errors = {};
  if (!canTransition(lead.stage, toStage)) errors.stage = `A lead cannot move from “${lead.stage}” to “${toStage}”.`;
  if (toStage === 'Lost' && !String(note || '').trim()) errors.note = 'A reason is required when marking a lead Lost.';
  if (toStage === 'Converted' && !lead.ownerId) errors.owner = 'Assign an owner before converting this lead.';
  return errors;
}

// ---------------------------------------------------------------------------
// Filtering / sorting
// ---------------------------------------------------------------------------
export function filterLeads(leads, { query = '', stage = 'All', service = 'All', ownerId = 'All', source = 'All' } = {}) {
  const q = query.trim().toLowerCase();
  return leads.filter((l) =>
    (stage === 'All' || l.stage === stage) &&
    (service === 'All' || l.serviceInterest === service) &&
    (ownerId === 'All' || l.ownerId === ownerId) &&
    (source === 'All' || l.source === source) &&
    (!q || [l.name, l.city, l.id, l.email].join(' ').toLowerCase().includes(q)));
}

export function sortBy(items, key, dir = 'asc') {
  const factor = dir === 'desc' ? -1 : 1;
  return [...items].sort((a, b) => {
    const av = a[key] ?? '', bv = b[key] ?? '';
    return String(av).localeCompare(String(bv), 'en-IN', { numeric: true }) * factor;
  });
}

// ---------------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------------
export const emptyOnboarding = () => Object.fromEntries(ONBOARDING_STEPS.map((s) => [s.key, { done: false, date: null }]));
export function onboardingProgress(checklist) {
  if (!checklist) return 0;
  const done = ONBOARDING_STEPS.filter((s) => checklist[s.key]?.done).length;
  return Math.round((done / ONBOARDING_STEPS.length) * 100);
}

// ---------------------------------------------------------------------------
// Conversion: lead -> client (pure; returns new client + engagement list)
// ---------------------------------------------------------------------------
export function leadToClient(lead, seq, nowISO) {
  const client = {
    id: `C-${1000 + seq}`,
    name: lead.name,
    city: lead.city || 'Mumbai',
    segment: lead.segment || 'Investor — India',
    phone: lead.phone || '',
    email: lead.email || '',
    ownerId: lead.ownerId || '',
    goals: lead.goalType ? [lead.goalType] : [],
    status: 'Active',
    since: nowISO,
    consent: { status: 'Not recorded', date: null },
    riskProfile: { status: 'Not recorded', date: null },
    onboarding: emptyOnboarding(),
    sourceLeadId: lead.id,
  };
  const engagements = lead.serviceInterest && lead.serviceInterest !== 'general'
    ? [{ id: `E-${1000 + seq}`, clientId: client.id, serviceId: lead.serviceInterest, status: 'Discovery', updatedAt: nowISO }]
    : [];
  return { client, engagements };
}

// ---------------------------------------------------------------------------
// Metrics for the executive overview
// ---------------------------------------------------------------------------
const dayMs = 86400000;
// Calendar-date semantics (not instants): an item due "today" is due today
// for the whole local day — comparing instants would flag it overdue from
// UTC midnight (05:30 IST) onwards.
const pad2 = (n) => String(n).padStart(2, '0');
export const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const daysUntil = (iso, now = new Date()) => {
  const key = iso ? String(iso).slice(0, 10) : null;
  if (!key || Number.isNaN(Date.parse(key))) return null;
  return Math.round((Date.parse(`${key}T12:00:00Z`) - Date.parse(`${dateKey(now)}T12:00:00Z`)) / dayMs);
};
export const isOverdue = (item, now = new Date()) =>
  Boolean(item.dueDate) && !['Done', 'Cancelled', 'Resolved', 'Closed'].includes(item.status) &&
  (daysUntil(item.dueDate, now) ?? 0) < 0;

export function computeOverview(db, now = new Date()) {
  const leads = db.leads || [];
  const byStage = Object.fromEntries(LEAD_STAGES.map((s) => [s, 0]));
  for (const l of leads) if (byStage[l.stage] !== undefined) byStage[l.stage] += 1;
  const byService = Object.fromEntries([...SERVICES.map((s) => s.id), 'general'].map((s) => [s, 0]));
  for (const l of leads) if (byService[l.serviceInterest] !== undefined) byService[l.serviceInterest] += 1;
  const decided = byStage.Converted + byStage.Lost;
  const openTasks = (db.tasks || []).filter((t) => ['Open', 'In Progress'].includes(t.status));
  const openTickets = (db.tickets || []).filter((t) => ['Open', 'In Progress', 'Waiting on Client'].includes(t.status));

  // Enquiries per day for the last 14 days (from createdAt)
  const trend = [];
  for (let i = 13; i >= 0; i--) {
    const day = new Date(now.getTime() - i * dayMs);
    const label = day.toISOString().slice(0, 10);
    trend.push({ label, count: leads.filter((l) => String(l.createdAt).slice(0, 10) === label).length });
  }

  return {
    totalLeads: leads.length,
    activeLeads: ACTIVE_STAGES.reduce((n, s) => n + byStage[s], 0),
    newLeads: byStage['New Enquiry'],
    converted: byStage.Converted,
    lost: byStage.Lost,
    conversionRate: decided ? Math.round((byStage.Converted / decided) * 100) : 0,
    clients: (db.clients || []).length,
    openTasks: openTasks.length,
    overdueTasks: openTasks.filter((t) => isOverdue(t, now)).length,
    openTickets: openTickets.length,
    overdueTickets: openTickets.filter((t) => isOverdue(t, now)).length,
    onboardingInProgress: (db.clients || []).filter((c) => c.status !== 'Archived' && onboardingProgress(c.onboarding) < 100).length,
    byStage, byService, trend,
  };
}

// ---------------------------------------------------------------------------
// CSV (reports & exports) — RFC-4180 quoting + spreadsheet formula-injection
// guard (OWASP): values whose first non-space character could start a
// formula (=, +, -, @, |, %) are prefixed with a text marker so spreadsheet
// apps treat them as literal text. Data is preserved, never altered otherwise.
// ---------------------------------------------------------------------------
export const csvEscape = (v) => {
  let s = String(v ?? '');
  if (/^\s*[=+\-@|%]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (headers, rows) =>
  [headers.join(','), ...rows.map((r) => headers.map((h) => csvEscape(r[h])).join(','))].join('\n') + '\n';

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------
export const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
// daysUntil lives with the overdue logic above (calendar-date semantics).

// ---------------------------------------------------------------------------
// Data integrity (demo store hardening)
// normalizeDb fills missing collections and raises ID counters above every
// existing numeric ID so nextId() can never collide after imports/reseeds.
// checkIntegrity reports problems read-only (duplicate IDs, dangling
// references, unknown stages/services) — surfaced in Settings & Audit.
// ---------------------------------------------------------------------------
const COLLECTIONS = ['users', 'leads', 'clients', 'engagements', 'tasks', 'tickets', 'audit'];
const ID_PREFIX = { lead: 'L', client: 'C', task: 'T', ticket: 'S', engagement: 'E' };
const maxNumericId = (items, prefix) => items.reduce((max, it) => {
  const m = new RegExp(`^${prefix}-(\\d+)$`).exec(String(it?.id || ''));
  return m ? Math.max(max, Number(m[1])) : max;
}, 0);

export function normalizeDb(db) {
  if (!db || typeof db !== 'object') return db;
  for (const c of COLLECTIONS) if (!Array.isArray(db[c])) db[c] = [];
  db.counters = db.counters && typeof db.counters === 'object' ? db.counters : {};
  const byKind = { lead: db.leads, client: db.clients, task: db.tasks, ticket: db.tickets, engagement: db.engagements };
  for (const [kind, items] of Object.entries(byKind)) {
    const needed = maxNumericId(items, ID_PREFIX[kind]) + 1;
    if (!Number.isFinite(db.counters[kind]) || db.counters[kind] < needed) db.counters[kind] = needed;
  }
  return db;
}

export function checkIntegrity(db) {
  const issues = [];
  const seen = (items, label) => {
    const ids = new Set();
    for (const it of items || []) {
      if (ids.has(it.id)) issues.push(`Duplicate ${label} ID ${it.id}.`);
      ids.add(it.id);
    }
    return ids;
  };
  const userIds = seen(db.users, 'user');
  const leadIds = seen(db.leads, 'lead');
  const clientIds = seen(db.clients, 'client');
  seen(db.engagements, 'engagement'); seen(db.tasks, 'task'); seen(db.tickets, 'ticket');
  const danglingOwner = (rec, label) => {
    if (rec.ownerId && !userIds.has(rec.ownerId)) issues.push(`${label} ${rec.id} references unknown owner ${rec.ownerId}.`);
  };
  for (const l of db.leads || []) {
    danglingOwner(l, 'Lead');
    if (!LEAD_STAGES.includes(l.stage)) issues.push(`Lead ${l.id} has unknown stage “${l.stage}”.`);
  }
  for (const c of db.clients || []) danglingOwner(c, 'Client');
  for (const t of db.tasks || []) {
    danglingOwner(t, 'Task');
    if (t.leadId && !leadIds.has(t.leadId)) issues.push(`Task ${t.id} references missing lead ${t.leadId}.`);
    if (t.clientId && !clientIds.has(t.clientId)) issues.push(`Task ${t.id} references missing client ${t.clientId}.`);
  }
  for (const t of db.tickets || []) {
    danglingOwner(t, 'Support ticket');
    if (t.clientId && !clientIds.has(t.clientId)) issues.push(`Support ticket ${t.id} references missing client ${t.clientId}.`);
  }
  for (const e of db.engagements || []) {
    if (e.clientId && !clientIds.has(e.clientId)) issues.push(`Engagement ${e.id} references missing client ${e.clientId}.`);
    if (!SERVICES.some((s) => s.id === e.serviceId)) issues.push(`Engagement ${e.id} references unknown service “${e.serviceId}”.`);
  }
  const byKind = { lead: db.leads, client: db.clients, task: db.tasks, ticket: db.tickets, engagement: db.engagements };
  for (const [kind, items] of Object.entries(byKind)) {
    const needed = maxNumericId(items || [], ID_PREFIX[kind]) + 1;
    if ((db.counters?.[kind] ?? 0) < needed) issues.push(`ID counter for ${kind}s is behind existing records (next ID could collide).`);
  }
  return issues;
}
