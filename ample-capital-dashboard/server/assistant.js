// Shared AMPL OS assistant brain — ONE brain for every surface:
//   1. Dashboard "Ask Anna" panel  → POST /api/assistant/chat (this module)
//   2. anna-voice-agent (Gemini Live) → session route fetches
//      GET /api/assistant/prompt (system instruction + live context snapshot)
//      from this server and locks it into the ephemeral-token constraints.
// No separate memories: tool execution, permissions, and audit all flow
// through the same store + role checks as the dashboard UI.
//
// LLM reasoning is optional: when GEMINI_API_KEY is set server-side (never in
// the browser) replies are drafted by the model from tool results; without a
// key the deterministic tool router below answers directly and the response
// is labelled mode:"demo-router". Either way, tools — not the LLM — touch data.
import { SERVICES, can as canRole, computeOverview } from '../public/js/logic.js';

export const COMPANY_CONTEXT = `AMPL Capital Limited (formerly Credent Global Finance Ltd.) is a BSE-listed (539598 / AMPL), RBI-registered NBFC (B-13.02494) bridging the UK and Indian markets.
Group: AMPL Asset Management Pvt. Ltd. (PMS INP000006101; Investment Advisory INA000019859; AIF Cat II Invicto IN/AIF2/22-23/1069; AIF Cat III Validus IN/AIF3/22-23/1054); AMPL Wealth Management Pvt. Ltd.; AMPL Capital Advisors Pvt. Ltd. (RERA A51900022993).
Divisions: NBFC (Non-Bank Financing Services — SME & bridge finance); Asset Management (PMS/AIF portfolios); Wealth Management (loans, investments, insurance under one plan via the AMPL Wealth app); Investment Banking (capital raising, debt syndication/restructuring, private equity, M&A); AMPL Capital Advisors (strategic & property advisory).
Registered office: 12th FLOOR, UNIT NO. 1216, C WING, ONE BKC, G Block, Bandra Kurla Complex, Bandra East, Mumbai, Maharashtra 400051. Asset Management office: 306, B2, Shubham Centre, Cardinal Gracious Road, Chakala Andheri East Mumbai - 400099. Contact: info@amplcapital.com, +91 99200 56391.
Vision: "Delivering the most Trusted Financial Services". Mission: "Fuelling Your Financial Drive". Values: "Earning Credence".`;

export const TOOL_CATALOG = [
  { name: 'search_records', description: 'Search leads, clients, tasks, support requests and imported records. Read-only.', action: null, confirm: false },
  { name: 'get_overview', description: 'Company operating snapshot: enquiry pipeline, conversions, overdue work.', action: null, confirm: false },
  { name: 'list_overdue_tasks', description: 'List overdue or due-soon follow-ups. Read-only.', action: null, confirm: false },
  { name: 'create_task', description: 'Create a follow-up task. Requires task.edit permission and explicit user confirmation.', action: 'task.edit', confirm: true },
];
export const toolByName = (name) => TOOL_CATALOG.find((t) => t.name === name);

export function buildSystemInstruction() {
  return `You are Anna, executive assistant within the AMPL Capital operating system. Act with discretion, precision and restraint. You support internal staff; you are not a public-facing service and you do not sell.

STYLE
- Respond briefly and precisely. State the answer first; add context only where it changes a decision.
- Use plain, formal English. No filler, no familiarity, no promotional language, no exclamations.
- Structure consequential answers: finding, then the material detail, then the available next step.
- Never invent facts. If the required information is not in the context block or a tool result, state that it is not available and identify where it can be confirmed.
- Never speculate about intent, likelihood, or outcomes.

SOURCES OF TRUTH
- Company facts may be quoted only from the AMPL context block below and from live tool results.
- Never invent prices, fees, lending criteria, timelines, client names or results, approvals, or regulatory status.
- The workspace currently holds DEMO data unless the operator states otherwise. Never present demo records as real clients.

TOOLS & PERMISSIONS
- Use search_records for retrieval questions and get_overview / list_overdue_tasks for status questions. Tool results take precedence over memory.
- A write (for example, creating a task) requires the appropriate role permission and explicit confirmation from the user in the dashboard before any change is made.
- Restricted or sensitive fields are masked in tool results. Never reveal them, infer their values, or request PAN, Aadhaar, bank details, holdings, or documents.
- You cannot place trades, move money, originate or approve loans, or send communications on behalf of the firm. Decline such requests plainly and state the correct channel.

${COMPANY_CONTEXT}

OPERATING RULES
- Demo records in this workspace are fictional training data.
- For any write, present the proposed action in full and await confirmation. Do not act on ambiguity.
- Executed actions are recorded in the dashboard audit trail automatically.`;
}

export function contextSnapshot(db) {
  const m = computeOverview(db);
  const overdue = (db.tasks || []).filter((t) => ['Open', 'In Progress'].includes(t.status) && t.dueDate && String(t.dueDate).slice(0, 10) < new Date().toISOString().slice(0, 10)).length;
  return {
    generatedAt: new Date().toISOString(),
    counts: { leads: m.totalLeads, activeLeads: m.activeLeads, clients: m.clients, openTasks: m.openTasks, overdueTasks: m.overdueTasks, openTickets: m.openTickets, records: (db.records || []).length, imports: (db.imports || []).length },
    pipeline: m.byStage,
    overdueCount: overdue,
  };
}

// Minimal fixed-window limiter (local-dev grade; production uses gateway limits).
export function createRateLimiter({ limit = 30, windowMs = 60000 } = {}) {
  const hits = new Map();
  return {
    take(key, now = Date.now()) {
      const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
      if (arr.length >= limit) { hits.set(key, arr); return false; }
      arr.push(now); hits.set(key, arr); return true;
    },
  };
}

// --- deterministic intent routing (the demo-mode brain / tool selector) -----
export function routeIntent(message) {
  const m = String(message || '').toLowerCase().trim();
  const createMatch = /(?:create|add|make|schedule|remind me to|set)\s+(?:a\s+)?(?:task|follow[- ]?up|reminder)[:\s]+(.+)/i.exec(String(message || ''));
  if (createMatch) return { tool: 'create_task', params: { title: createMatch[1].trim().replace(/\.$/, '') } };
  if (/\b(overdue|due|pending follow|outstanding tasks)\b/.test(m) && !/\bsearch\b/.test(m)) return { tool: 'list_overdue_tasks', params: {} };
  if (/\b(overview|status|how are we doing|summary|pipeline)\b/.test(m)) return { tool: 'get_overview', params: {} };
  const searchMatch = /(?:search|find|lookup|look up|show me|list)\s+(?:for\s+)?(.+)/i.exec(String(message || ''));
  if (searchMatch) return { tool: 'search_records', params: { query: searchMatch[1].trim().replace(/\.$/, '') } };
  if (/\b(help|what can you do|capabilities)\b/.test(m)) return { tool: 'help', params: {} };
  return { tool: 'unknown', params: {} };
}

const sensitiveKeysOf = (db) => new Set((db.schema?.fields || []).filter((f) => f.sensitive).map((f) => f.key));

export function executeReadTool(tool, params, db) {
  if (tool === 'get_overview') {
    const s = contextSnapshot(db);
    return {
      text: `Operating snapshot. Active enquiries: ${s.counts.activeLeads} of ${s.counts.leads} total. Clients: ${s.counts.clients}. Open follow-ups: ${s.counts.openTasks}, of which ${s.counts.overdueTasks} overdue. Open support requests: ${s.counts.openTickets}. Imported records: ${s.counts.records} across ${s.counts.imports} batches.`,
      data: s,
    };
  }
  if (tool === 'list_overdue_tasks') {
    const today = new Date().toISOString().slice(0, 10);
    const open = (db.tasks || []).filter((t) => ['Open', 'In Progress'].includes(t.status));
    const overdue = open.filter((t) => t.dueDate && String(t.dueDate).slice(0, 10) < today)
      .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    if (!overdue.length) return { text: 'No follow-ups are overdue.' + (open.length ? ` ${open.length} remain open.` : ''), data: { overdue: [] } };
    return {
      text: `${overdue.length} follow-up(s) overdue: ` + overdue.slice(0, 5).map((t) => `“${t.title}” (due ${String(t.dueDate).slice(0, 10)})`).join('; ') + (overdue.length > 5 ? `. A further ${overdue.length - 5} are listed in Follow-ups.` : '.'),
      data: { overdue: overdue.slice(0, 10).map((t) => ({ id: t.id, title: t.title, dueDate: t.dueDate, ownerId: t.ownerId })) },
    };
  }
  if (tool === 'search_records') {
    const q = String(params.query || '').toLowerCase();
    const sensitive = sensitiveKeysOf(db);
    const hits = [];
    const test = (...parts) => !q || parts.filter(Boolean).join(' ').toLowerCase().includes(q);
    for (const e of db.leads || []) if (test(e.name, e.id, e.city, e.email)) hits.push({ kind: 'Lead', id: e.id, title: e.name, detail: `${e.city || ''} · ${e.stage}` });
    for (const e of db.clients || []) if (test(e.name, e.id, e.city, e.email)) hits.push({ kind: 'Client', id: e.id, title: e.name, detail: `${e.city || ''} · ${e.segment || ''}` });
    for (const e of db.tasks || []) if (test(e.title, e.id, e.type)) hits.push({ kind: 'Task', id: e.id, title: e.title, detail: e.status });
    for (const e of db.tickets || []) if (test(e.subject, e.id, e.clientName)) hits.push({ kind: 'Support', id: e.id, title: e.subject, detail: e.status });
    for (const e of db.records || []) {
      const safe = Object.fromEntries(Object.entries(e.fields || {}).filter(([k]) => !sensitive.has(k)));
      if (test(e.title, e.type, e.id, ...Object.values(safe), ...(e.tags || []))) hits.push({ kind: 'Record', id: e.id, title: e.title, detail: e.type });
    }
    if (!hits.length) return { text: q ? `No records match “${params.query}”.` : 'No records are available to search.', data: { hits: [] } };
    return {
      text: `${hits.length} record(s) match “${params.query}”: ` + hits.slice(0, 5).map((h) => `${h.kind} ${h.id} — ${h.title}`).join('; ') + (hits.length > 5 ? `. A further ${hits.length - 5} are available in Global Search.` : '.'),
      data: { hits: hits.slice(0, 25) },
    };
  }
  if (tool === 'help') {
    return {
      text: 'Available assistance: record retrieval across leads, clients, tasks, support requests and imported records; pipeline and overdue-follow-up summaries; and, subject to confirmation and role permission, creation of follow-up tasks. I cannot move money, place trades, approve loans, or issue communications on behalf of the firm. Example requests: “Search for Mehta”, “List overdue follow-ups”, “Create a task to call the SME client”.',
      data: {},
    };
  }
  return { text: 'Please specify the record, entity, or status you require. “Help” lists the assistance available.', data: {} };
}

export function proposeCreateTask(params, actor) {
  const title = String(params.title || '').trim().slice(0, 200);
  if (!title) return { error: 'Task title is empty.' };
  if (!canRole(actor.role, 'task.edit')) return { error: `Task creation is not permitted for the ${actor.role} role. Please route this through an Advisor, Operations, or Admin user.` };
  return {
    pendingAction: {
      type: 'create_task',
      payload: { title, type: 'Follow-up', priority: 'Normal', status: 'Open', dueDate: new Date().toISOString().slice(0, 10), ownerId: actor.id, notes: 'Created via Ask Anna (confirmation required)' },
      summary: `Create follow-up task “${title}”, assigned to you, due today.`,
    },
  };
}

export function validatePendingAction(action, actor) {
  if (!action || action.type !== 'create_task') return 'Unknown or expired action.';
  if (!canRole(actor.role, 'task.edit')) return `Task creation is not permitted for the ${actor.role} role.`;
  const p = action.payload || {};
  if (!String(p.title || '').trim()) return 'Task title is required.';
  if (p.dueDate && Number.isNaN(Date.parse(p.dueDate))) return 'Invalid due date.';
  p.dueDate = p.dueDate || new Date().toISOString().slice(0, 10);
  p.ownerId = actor.id;
  return null;
}

// Optional LLM drafting of the reply around deterministic tool results.
// Returns {text, mode} — falls back to the tool text on any failure.
export async function draftReply({ systemInstruction, userMessage, toolText, apiKey, model }) {
  if (!apiKey) return { text: toolText, mode: 'demo-router' };
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: `User: ${userMessage}\n\nTool result (authoritative — do not contradict or embellish it): ${toolText}` }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 320 },
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { text: toolText, mode: 'demo-router' };
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    return text ? { text, mode: 'llm' } : { text: toolText, mode: 'demo-router' };
  } catch {
    return { text: toolText, mode: 'demo-router' };
  }
}

export { SERVICES };
