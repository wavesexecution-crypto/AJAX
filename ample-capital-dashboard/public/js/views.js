// All dashboard views. Each render(ctx, root) builds its HTML and wires its
// own events. ctx = { db, me, can(action), persist(), audit(), userName(id),
// go(route), toast(). } — provided by app.js; refresh by re-calling render.
import {
  SERVICES, serviceName, GOAL_TYPES, LEAD_SOURCES, SEGMENTS,
  LEAD_STAGES, ACTIVE_STAGES, TASK_PRIORITIES, TASK_STATUSES, TICKET_STATUSES, TICKET_CATEGORIES,
  ENGAGEMENT_STATUSES, ONBOARDING_STEPS, can as canRole, validateLead, validateTask, validateTicket,
  validateStageMove, filterLeads, onboardingProgress, leadToClient, computeOverview, toCsv,
  fmtDate, daysUntil, isOverdue, canTransition, checkIntegrity,
} from './logic.js';
import { barChart, donutChart, trendChart } from './charts.js';
import { TARGET_FIELDS, autoMap, transformRow, findDuplicate, naturalKey } from './importLogic.js';

// Schema-driven vocabularies (Configuration view overrides code defaults).
const schemaLists = (ctx) => ({
  stages: ctx.db.schema?.leadStages?.length ? ctx.db.schema.leadStages : LEAD_STAGES,
  segments: ctx.db.schema?.segments?.length ? ctx.db.schema.segments : SEGMENTS,
  ticketCategories: ctx.db.schema?.ticketCategories?.length ? ctx.db.schema.ticketCategories : TICKET_CATEGORIES,
});
const sensitiveKeysOf = (ctx) => new Set((ctx.db.schema?.fields || []).filter((f) => f.sensitive).map((f) => f.key));
import { esc, stageBadge, emptyState, openModal, closeModal, showErrors, openDrawer, closeDrawer, download, icon } from './ui.js';
import { nextId } from './store.js';

const lockNote = (what) => `<div class="lock-note" role="note"><span class="inline-icon" aria-hidden="true">${icon('lock', 14)}</span><span>You are viewing as <b>Viewer</b> (read-only). ${esc(what)} — switch role in the header to try it, or ask an Admin for access.</span></div>`;
const dueText = (iso) => {
  const n = daysUntil(iso);
  if (n === null) return '<span class="due-ok">No due date</span>';
  if (n < 0) return `<span class="due-overdue">Overdue by ${-n}d</span>`;
  if (n === 0) return '<span class="due-overdue">Due today</span>';
  if (n <= 2) return `<span class="due-soon">Due in ${n}d</span>`;
  return `<span class="due-ok">Due in ${n}d</span>`;
};
const ownerOpts = (ctx, selected = '') =>
  `<option value="">Unassigned</option>` + ctx.db.users.map((u) => `<option value="${u.id}" ${u.id === selected ? 'selected' : ''}>${esc(u.name.replace(' (Demo)', ''))} — ${esc(u.role)}</option>`).join('');
const serviceOpts = (selected = '') =>
  `<option value="general" ${selected === 'general' ? 'selected' : ''}>Not sure yet / General enquiry</option>` +
  SERVICES.map((s) => `<option value="${s.id}" ${s.id === selected ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
const linkedName = (ctx, leadId, clientId) => {
  if (clientId) return ctx.db.clients.find((c) => c.id === clientId)?.name || clientId;
  if (leadId) return ctx.db.leads.find((l) => l.id === leadId)?.name || leadId;
  return '—';
};

// ===========================================================================
// OVERVIEW
// ===========================================================================
export function renderOverview(ctx, root) {
  const m = computeOverview(ctx.db);
  const upcoming = ctx.db.tasks
    .filter((t) => ['Open', 'In Progress'].includes(t.status))
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))
    .slice(0, 6);
  const recentAudit = ctx.db.audit.slice(0, 6);
  const railWord = ['come', 'plan', 'grow'];

  root.innerHTML = `
    <div class="view-head">
      <div><h2>Good day, ${esc(ctx.me.name.split(' ')[0])}.</h2>
      <p>AMPL Capital at a glance — enquiries, clients, follow-ups and support. Every number below is calculated live from the demo records in this browser.</p></div>
      <div class="spacer">
        <button class="btn" data-go="reports">View reports</button>
        ${ctx.can('task.edit') ? `<button class="btn primary" id="ov-new-task">+ New follow-up</button>` : ''}
      </div>
    </div>

    <div class="grid-kpis">
      <div class="kpi"><div class="k-label">Open enquiries</div><div class="k-value">${m.activeLeads}</div>
        <div class="k-note">${m.newLeads} new, awaiting first contact</div><button class="k-link" data-go="leads">Open pipeline →</button></div>
      <div class="kpi navy"><div class="k-label">Clients</div><div class="k-value">${m.clients}</div>
        <div class="k-note">${m.onboardingInProgress} still onboarding</div><button class="k-link" data-go="clients">Client directory →</button></div>
      <div class="kpi slate"><div class="k-label">Conversion</div><div class="k-value">${m.conversionRate}%</div>
        <div class="k-note">${m.converted} converted · ${m.lost} lost (of decided)</div></div>
      <div class="kpi peach"><div class="k-label">Follow-ups due</div><div class="k-value">${m.openTasks}</div>
        <div class="k-note">${m.overdueTasks} overdue</div><button class="k-link" data-go="tasks">Follow-ups →</button></div>
      <div class="kpi red"><div class="k-label">Open support</div><div class="k-value">${m.openTickets}</div>
        <div class="k-note">${m.overdueTickets} past due date</div>
        ${m.overdueTickets ? `<button class="k-link" data-go="support">Needs attention →</button>` : `<button class="k-link" data-go="support">Support queue →</button>`}</div>
    </div>

    <div class="card section-gap" aria-label="Enquiry pipeline">
      <h3>Enquiry pipeline</h3><p class="card-sub">From first enquiry to converted client — echoing AMPL Wealth’s published 3-step approach: <b>understand · structure · track</b>.</p>
      <div class="rail">
        ${ACTIVE_STAGES.map((s) => `
          <div class="rail-step"><div class="r-name">${esc(s)}</div><div class="r-num">${m.byStage[s]}</div></div>`).join('')}
        <div class="rail-step"><div class="r-name">Converted</div><div class="r-num">${m.byStage.Converted}</div></div>
        <div class="rail-step dim"><div class="r-name">On Hold</div><div class="r-num">${m.byStage['On Hold']}</div></div>
        <div class="rail-step dim"><div class="r-name">Lost</div><div class="r-num">${m.byStage.Lost}</div></div>
      </div>
      <p class="small muted" style="margin:0">Pipeline stages are a <b>proposed</b> workflow for this dashboard — the firm’s actual internal stages need owner confirmation.</p>
    </div>

    <div class="grid-2">
      <div class="card"><h3>Enquiries per day</h3><p class="card-sub">Last 14 days, from enquiry <code>createdAt</code>. Demo data clusters near “today” by design.</p>${trendChart(m.trend)}</div>
      <div class="card"><h3>Pipeline by stage</h3><p class="card-sub">All ${m.totalLeads} demo leads.</p>
        ${donutChart(LEAD_STAGES.map((s) => ({ label: s, value: m.byStage[s] })))}</div>
    </div>

    <div class="grid-2">
      <div class="card"><h3>Due &amp; overdue follow-ups</h3><p class="card-sub">Soonest first. Click a row to open it.</p>
        ${upcoming.length ? `<ul class="mini-list">${upcoming.map((t) => `
          <li><div class="grow"><button class="btn ghost small" style="padding:0;font-size:14px" data-open-task="${t.id}">${esc(t.title)}</button>
          <div class="row-sub">${esc(linkedName(ctx, t.leadId, t.clientId))} · ${esc(ctx.userName(t.ownerId))}</div></div>${dueText(t.dueDate)}</li>`).join('')}</ul>`
          : emptyState('Nothing due', 'There are no open follow-ups right now.')}
      </div>
      <div class="card"><h3>Recent activity</h3><p class="card-sub">Latest audit events in this demo workspace.</p>
        ${recentAudit.length ? `<ul class="mini-list">${recentAudit.map((a) => `
          <li><span class="avatar ${a.actor === 'U-1' ? '' : 'navy'}" style="width:30px;height:30px;font-size:11px">${esc(ctx.initials(a.actor))}</span>
          <div class="grow"><div>${esc(a.detail)}</div><div class="row-sub">${esc(fmtDate(a.ts))} · ${esc(ctx.userName(a.actor))}</div></div></li>`).join('')}</ul>`
          : emptyState('No activity yet', 'Actions you take will be recorded here.')}
        <p style="margin:12px 0 0"><button class="btn small" data-go="settings">Open full audit trail →</button></p>
      </div>
    </div>`;

  root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => ctx.go(b.dataset.go)));
  root.querySelectorAll('[data-open-task]').forEach((b) => b.addEventListener('click', () => openTaskDrawer(ctx, b.dataset.openTask)));
  root.querySelector('#ov-new-task')?.addEventListener('click', () => taskModal(ctx));
}

// ===========================================================================
// LEADS
// ===========================================================================
let leadFilter = { query: '', stage: 'All', service: 'All', ownerId: 'All', source: 'All', sortKey: 'createdAt', sortDir: 'desc' };

export function renderLeads(ctx, root) {
  const leads = filterLeads(ctx.db.leads, leadFilter);
  const sorted = [...leads].sort((a, b) => {
    const av = String(a[leadFilter.sortKey] ?? ''), bv = String(b[leadFilter.sortKey] ?? '');
    return av.localeCompare(bv, 'en-IN', { numeric: true }) * (leadFilter.sortDir === 'desc' ? -1 : 1);
  });
  const arrow = (k) => leadFilter.sortKey === k ? (leadFilter.sortDir === 'desc' ? ' ↓' : ' ↑') : '';
  const canEdit = ctx.can('lead.edit');

  root.innerHTML = `
    <div class="view-head"><div><h2>Leads &amp; enquiries</h2>
      <p>From first enquiry to converted client. Website, phone and WhatsApp enquiries land here first; work them to a discovery meeting, a shared plan, and — when ready — a converted client.</p></div>
      <div class="spacer">${canEdit ? `<button class="btn primary" id="new-lead">+ New enquiry</button>` : ''}</div></div>
    ${!canEdit ? lockNote('editing the pipeline is disabled') : ''}
    <div class="card">
      <div class="toolbar" role="search">
        <input type="search" id="lf-q" placeholder="Search name, city, ID, email…" value="${esc(leadFilter.query)}" aria-label="Search leads">
        <select id="lf-stage" aria-label="Filter by stage"><option>All</option>${schemaLists(ctx).stages.map((s) => `<option ${leadFilter.stage === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
        <select id="lf-service" aria-label="Filter by service interest"><option value="All">All services</option>${SERVICES.map((s) => `<option value="${s.id}" ${leadFilter.service === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="general" ${leadFilter.service === 'general' ? 'selected' : ''}>Not sure yet</option></select>
        <select id="lf-owner" aria-label="Filter by owner"><option value="All">All owners</option>${ctx.db.users.map((u) => `<option value="${u.id}" ${leadFilter.ownerId === u.id ? 'selected' : ''}>${esc(u.name.replace(' (Demo)', ''))}</option>`).join('')}</select>
        <select id="lf-source" aria-label="Filter by source"><option value="All">All sources</option>${LEAD_SOURCES.map((s) => `<option ${leadFilter.source === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
        <span class="tb-label" id="lf-count">${sorted.length} of ${ctx.db.leads.length}</span>
      </div>
      <div class="table-wrap"><table>
        <thead><tr>
          <th><button class="sort" data-sort="name">Enquiry${arrow('name')}</button></th>
          <th><button class="sort" data-sort="stage">Stage${arrow('stage')}</button></th>
          <th>Service interest</th><th class="col-hide-sm">Source</th><th>Owner</th>
          <th><button class="sort" data-sort="createdAt">Received${arrow('createdAt')}</button></th>
        </tr></thead>
        <tbody>${sorted.length ? sorted.map((l) => `
          <tr data-lead="${l.id}" tabindex="0">
            <td><div class="row-title">${esc(l.name)}</div><div class="row-sub">${esc(l.city)} · <span class="mono">${l.id}</span></div></td>
            <td>${stageBadge(l.stage)}</td>
            <td>${l.serviceInterest === 'general' ? 'Not sure yet' : esc(serviceName(l.serviceInterest))}<div class="row-sub">${esc(l.goalType || '')}</div></td>
            <td class="col-hide-sm">${esc(l.source)}</td><td>${esc(ctx.userName(l.ownerId) || 'Unassigned')}</td>
            <td>${fmtDate(l.createdAt)}</td>
          </tr>`).join('') : `<tr class="no-click"><td colspan="6">${emptyState('No enquiries match', 'Try widening the filters, or clear the search.', `<p style="margin-top:12px"><button class="btn small" id="lf-clear">Clear filters</button></p>`)}</td></tr>`}
        </tbody></table></div>
    </div>`;

  const upd = (patch) => { leadFilter = { ...leadFilter, ...patch }; renderLeads(ctx, root); const q = root.querySelector('#lf-q'); if (document.activeElement?.id?.startsWith('lf-')) q?.focus(); };
  root.querySelector('#lf-q')?.addEventListener('input', (e) => upd({ query: e.target.value }));
  root.querySelector('#lf-stage')?.addEventListener('change', (e) => upd({ stage: e.target.value }));
  root.querySelector('#lf-service')?.addEventListener('change', (e) => upd({ service: e.target.value }));
  root.querySelector('#lf-owner')?.addEventListener('change', (e) => upd({ ownerId: e.target.value }));
  root.querySelector('#lf-source')?.addEventListener('change', (e) => upd({ source: e.target.value }));
  root.querySelector('#lf-clear')?.addEventListener('click', () => { leadFilter = { query: '', stage: 'All', service: 'All', ownerId: 'All', source: 'All', sortKey: 'createdAt', sortDir: 'desc' }; renderLeads(ctx, root); });
  root.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sort;
    upd({ sortKey: k, sortDir: leadFilter.sortKey === k && leadFilter.sortDir === 'asc' ? 'desc' : 'asc' });
  }));
  root.querySelectorAll('[data-lead]').forEach((tr) => {
    tr.addEventListener('click', () => openLeadDrawer(ctx, tr.dataset.lead));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openLeadDrawer(ctx, tr.dataset.lead); });
  });
  root.querySelector('#new-lead')?.addEventListener('click', () => leadModal(ctx));
}

function leadFormHtml(ctx, lead = {}) {
  return `<div class="form-grid">
    <div class="field full"><label for="f-name">Full name *</label><input id="f-name" name="name" required value="${esc(lead.name || '')}" placeholder="e.g. Aarav Mehta"></div>
    <div class="field"><label for="f-phone">Phone</label><input id="f-phone" name="phone" inputmode="tel" value="${esc(lead.phone || '')}" placeholder="+91 …"><span class="hint">Demo only — never enter a real customer’s number here.</span></div>
    <div class="field"><label for="f-email">Email</label><input id="f-email" name="email" type="email" value="${esc(lead.email || '')}" placeholder="name@example.com"></div>
    <div class="field"><label for="f-city">City</label><input id="f-city" name="city" value="${esc(lead.city || 'Mumbai')}"></div>
    <div class="field"><label for="f-service">Service interest</label><select id="f-service" name="serviceInterest">${serviceOpts(lead.serviceInterest || 'general')}</select><span class="hint">AMPL’s published divisions at amplcapital.com</span></div>
    <div class="field"><label for="f-goal">Goal (if known)</label><select id="f-goal" name="goalType"><option value="">—</option>${GOAL_TYPES.map((g) => `<option ${lead.goalType === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
    <div class="field"><label for="f-source">Source</label><select id="f-source" name="source">${LEAD_SOURCES.map((s) => `<option ${lead.source === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
    <div class="field"><label for="f-segment">Segment</label><select id="f-segment" name="segment">${schemaLists(ctx).segments.map((s) => `<option ${lead.segment === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
    <div class="field"><label for="f-owner">Owner</label><select id="f-owner" name="ownerId">${ownerOpts(ctx, lead.ownerId || '')}</select></div>
    <div class="field full"><label for="f-notes">Notes</label><textarea id="f-notes" name="notes" placeholder="What did they ask about? Preferred contact time?">${esc(lead.notes || '')}</textarea></div>
  </div>`;
}

function leadModal(ctx, lead = null) {
  openModal({
    title: lead ? 'Edit enquiry' : 'New enquiry',
    sub: 'Demo record — stored only in this browser.',
    bodyHtml: leadFormHtml(ctx, lead || {}),
    onSubmit(data, form) {
      const errors = validateLead(data, { existingPhone: lead?.phone ?? null });
      if (Object.keys(errors).length) { showErrors(form, errors); return false; }
      const now = new Date().toISOString();
      if (lead) {
        Object.assign(lead, { ...data, updatedAt: now });
        ctx.audit('lead.edit', `${lead.name} updated`);
        ctx.toast('Enquiry updated.');
      } else {
        const rec = { id: nextId(ctx.db, 'lead'), ...data, stage: 'New Enquiry', createdAt: now, updatedAt: now };
        ctx.db.leads.unshift(rec);
        ctx.audit('lead.create', `New enquiry ${rec.id} — ${rec.name}`);
        ctx.toast('Enquiry added to the pipeline.');
      }
      ctx.persist(); ctx.refresh();
    },
  });
}

export function openLeadDrawer(ctx, id) {
  const lead = ctx.db.leads.find((l) => l.id === id);
  if (!lead) return;
  const canEdit = ctx.can('lead.edit');
  const nextStages = schemaLists(ctx).stages.filter((s) => canTransition(lead.stage, s) || !LEAD_STAGES.includes(s) || !LEAD_STAGES.includes(lead.stage));
  const linkedTasks = ctx.db.tasks.filter((t) => t.leadId === id);
  const existingClient = ctx.db.clients.find((c) => c.sourceLeadId === id);
  openDrawer(`
    <div class="drawer-head">
      <div style="flex:1"><div class="mono">${lead.id}</div><h3>${esc(lead.name)}</h3>
      <div class="row-sub">${esc(lead.city)} · ${esc(fmtDate(lead.createdAt))} · via ${esc(lead.source)}</div></div>
      <button class="btn small" data-drawer-close aria-label="Close">✕</button>
    </div>
    <div class="drawer-body">
      ${stageBadge(lead.stage)} <span class="small muted">Owner: ${esc(ctx.userName(lead.ownerId) || 'Unassigned')}</span>
      <dl class="detail-grid">
        <dt>Phone</dt><dd>${esc(lead.phone || '—')}</dd>
        <dt>Email</dt><dd>${esc(lead.email || '—')}</dd>
        <dt>Service interest</dt><dd>${lead.serviceInterest === 'general' ? 'Not sure yet' : esc(serviceName(lead.serviceInterest))}</dd>
        <dt>Goal</dt><dd>${esc(lead.goalType || '—')}</dd>
        <dt>Segment</dt><dd>${esc(lead.segment || '—')}</dd>
        <dt>Notes</dt><dd>${esc(lead.notes || '—')}</dd>
      </dl>
      ${existingClient ? `<div class="note-box">Converted to client <button class="btn ghost small" id="go-client" style="padding:0">${existingClient.id} — ${esc(existingClient.name)}</button></div>` : ''}
      ${canEdit ? `
      <h4 style="margin:20px 0 8px">Move enquiry</h4>
      <div class="field"><label for="d-stage">Next stage</label>
        <select id="d-stage">${nextStages.map((s) => `<option>${esc(s)}</option>`).join('')}</select>
        <span class="hint" id="d-stage-hint">${lead.stage === 'New Enquiry' ? 'Marking “Lost” needs a reason below.' : '“Converted” creates a client profile. “Lost” needs a reason.'}</span></div>
      <div class="field"><label for="d-note">Note / reason</label><input id="d-note" placeholder="Required for Lost"></div>
      <p class="small err" id="d-stage-err" style="color:var(--bad);font-weight:600"></p>` : lockNote('moving enquiries is disabled')}
      <h4 style="margin:22px 0 8px">Linked follow-ups (${linkedTasks.length})</h4>
      ${linkedTasks.length ? `<ul class="mini-list">${linkedTasks.map((t) => `<li><div class="grow">${esc(t.title)}<div class="row-sub">${fmtDate(t.dueDate)} · ${esc(t.status)}</div></div></li>`).join('')}</ul>` : `<p class="muted small">No follow-ups yet.</p>`}
    </div>
    <div class="drawer-foot">
      ${canEdit ? `<button class="btn primary" id="d-save">Save stage</button>
      <button class="btn" id="d-task">+ Follow-up</button>
      <button class="btn" id="d-edit">Edit details</button>` : `<button class="btn" data-drawer-close>Close</button>`}
    </div>`);

  const drawer = document.querySelector('#drawer');
  drawer.querySelector('#go-client')?.addEventListener('click', () => openClientDrawer(ctx, existingClient.id));
  drawer.querySelector('#d-save')?.addEventListener('click', () => {
    const toStage = drawer.querySelector('#d-stage').value;
    const note = drawer.querySelector('#d-note').value;
    // Custom (admin-configured) stages move freely; built-in stages keep
    // the enforced transition map + Lost/Converted rules.
    const errors = (LEAD_STAGES.includes(lead.stage) && LEAD_STAGES.includes(toStage))
      ? validateStageMove(lead, toStage, note)
      : (toStage === 'Lost' && !String(note || '').trim() ? { note: 'A reason is required when marking a lead Lost.' } : {});
    const errEl = drawer.querySelector('#d-stage-err');
    if (Object.keys(errors).length) { errEl.textContent = Object.values(errors).join(' '); return; }
    const from = lead.stage;
    lead.stage = toStage; lead.updatedAt = new Date().toISOString();
    if (note) lead.notes = lead.notes ? `${lead.notes} [${fmtDate(lead.updatedAt)}] ${note}` : note;
    ctx.audit('lead.stage', `${lead.name}: ${from} → ${toStage}${note ? ` — ${note}` : ''}`);
    if (toStage === 'Converted' && !existingClient) {
      const { client, engagements } = leadToClient(lead, ctx.db.counters.client - 1000, lead.updatedAt);
      client.id = nextId(ctx.db, 'client');
      engagements.forEach((e) => { e.id = nextId(ctx.db, 'engagement'); e.clientId = client.id; ctx.db.engagements.push(e); });
      ctx.db.clients.unshift(client);
      ctx.audit('lead.convert', `${lead.name} converted to ${client.id}`);
      ctx.toast(`Converted — client ${client.id} created.`);
    } else {
      ctx.toast(`Enquiry moved to “${toStage}”.`);
    }
    ctx.persist(); closeDrawer(); ctx.refresh();
  });
  drawer.querySelector('#d-task')?.addEventListener('click', () => { closeDrawer(); taskModal(ctx, { leadId: id }); });
  drawer.querySelector('#d-edit')?.addEventListener('click', () => { closeDrawer(); leadModal(ctx, lead); });
}

// ===========================================================================
// CLIENTS
// ===========================================================================
let clientQuery = '';
export function renderClients(ctx, root) {
  const q = clientQuery.trim().toLowerCase();
  const clients = ctx.db.clients.filter((c) => !q || [c.name, c.city, c.id, c.segment].join(' ').toLowerCase().includes(q));
  root.innerHTML = `
    <div class="view-head"><div><h2>Clients</h2>
      <p>Households and individuals the firm serves — with onboarding progress, consent and risk-profile status tracked as <b>statuses only</b>. No PAN, Aadhaar, bank details, holdings, or documents are stored here.</p></div>
      <div class="spacer">${ctx.can('client.edit') ? `<button class="btn primary" id="new-client">+ New client</button>` : ''}</div></div>
    ${!ctx.can('client.edit') ? lockNote('client editing is disabled') : ''}
    <div class="card">
      <div class="toolbar"><input type="search" id="cq" placeholder="Search name, city, segment…" value="${esc(clientQuery)}" aria-label="Search clients">
      <span class="tb-label">${clients.length} of ${ctx.db.clients.length} clients</span></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Client</th><th>Segment</th><th class="col-hide-sm">Goals</th><th>Advisor</th><th>Onboarding</th><th class="col-hide-sm">Consent</th><th class="col-hide-sm">Risk profile</th><th>Status</th></tr></thead>
        <tbody>${clients.length ? clients.map((c) => { const p = onboardingProgress(c.onboarding); return `
          <tr data-client="${c.id}" tabindex="0">
            <td><div class="row-title">${esc(c.name)}</div><div class="row-sub">${esc(c.city)} · <span class="mono">${c.id}</span> · since ${fmtDate(c.since)}</div></td>
            <td>${esc(c.segment)}</td>
            <td class="col-hide-sm">${(c.goals || []).map((g) => `<span class="tag">${esc(g)}</span>`).join('')}</td>
            <td>${esc(ctx.userName(c.ownerId))}</td>
            <td style="min-width:130px"><div class="progress" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div><div class="row-sub">${p}%</div></td>
            <td class="col-hide-sm">${stageBadge(c.consent?.status || 'Not recorded')}</td>
            <td class="col-hide-sm">${stageBadge(c.riskProfile?.status || 'Not recorded')}</td>
            <td>${stageBadge(c.status)}</td>
          </tr>`; }).join('') : `<tr class="no-click"><td colspan="8">${emptyState('No clients match', 'Try a different search.')}</td></tr>`}
        </tbody></table></div>
    </div>`;
  root.querySelector('#cq')?.addEventListener('input', (e) => { clientQuery = e.target.value; renderClients(ctx, root); root.querySelector('#cq')?.focus(); });
  root.querySelectorAll('[data-client]').forEach((tr) => {
    tr.addEventListener('click', () => openClientDrawer(ctx, tr.dataset.client));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openClientDrawer(ctx, tr.dataset.client); });
  });
  root.querySelector('#new-client')?.addEventListener('click', () => clientModal(ctx));
}

function clientModal(ctx) {
  openModal({
    title: 'New client (demo)',
    sub: 'Creates a client profile with a fresh onboarding checklist. No sensitive identifiers are collected.',
    bodyHtml: `<div class="form-grid">
      <div class="field full"><label>Full name *</label><input name="name" required placeholder="e.g. Aarav Mehta"></div>
      <div class="field"><label>Phone</label><input name="phone" placeholder="+91 … (demo)"></div>
      <div class="field"><label>Email</label><input name="email" type="email" placeholder="name@example.com"></div>
      <div class="field"><label>City</label><input name="city" value="Mumbai"></div>
      <div class="field"><label>Segment</label><select name="segment">${schemaLists(ctx).segments.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
      <div class="field"><label>Primary goal</label><select name="goalType"><option value="">—</option>${GOAL_TYPES.map((g) => `<option>${esc(g)}</option>`).join('')}</select></div>
      <div class="field"><label>Advisor</label><select name="ownerId">${ownerOpts(ctx, ctx.me.id)}</select></div>
    </div>`,
    onSubmit(data, form) {
      const errors = validateLead(data);
      if (errors.name) { showErrors(form, errors); return false; }
      const now = new Date().toISOString();
      const client = {
        id: nextId(ctx.db, 'client'), name: data.name.trim(), phone: data.phone || '', email: data.email || '',
        city: data.city || 'Mumbai', segment: data.segment, ownerId: data.ownerId || '',
        goals: data.goalType ? [data.goalType] : [], status: 'Onboarding', since: now,
        consent: { status: 'Not recorded', date: null }, riskProfile: { status: 'Not recorded', date: null },
        onboarding: JSON.parse(JSON.stringify(Object.fromEntries(ONBOARDING_STEPS.map((s) => [s.key, { done: false, date: null }])))),
        sourceLeadId: '',
      };
      ctx.db.clients.unshift(client);
      ctx.audit('client.create', `${client.name} added (${client.id})`);
      ctx.persist(); ctx.refresh(); ctx.toast('Client created.');
    },
  });
}

export function openClientDrawer(ctx, id) {
  const client = ctx.db.clients.find((c) => c.id === id);
  if (!client) return;
  const canEdit = ctx.can('client.edit');
  const canOnboard = ctx.can('onboarding.edit');
  const engagements = ctx.db.engagements.filter((e) => e.clientId === id);
  const tasks = ctx.db.tasks.filter((t) => t.clientId === id);
  const tickets = ctx.db.tickets.filter((t) => t.clientId === id);
  const auditFor = ctx.db.audit.filter((a) => a.detail.includes(client.name)).slice(0, 6);
  const progress = onboardingProgress(client.onboarding);

  openDrawer(`
    <div class="drawer-head"><div style="flex:1"><div class="mono">${client.id}</div><h3>${esc(client.name)}</h3>
    <div class="row-sub">${esc(client.city)} · ${esc(client.segment)} · client since ${fmtDate(client.since)}</div></div>
    <button class="btn small" data-drawer-close aria-label="Close">✕</button></div>
    <div class="drawer-body">
      ${stageBadge(client.status)} <span class="small muted">Advisor: ${esc(ctx.userName(client.ownerId))}</span>
      <dl class="detail-grid">
        <dt>Phone</dt><dd>${esc(client.phone || '—')}</dd>
        <dt>Email</dt><dd>${esc(client.email || '—')}</dd>
        <dt>Goals</dt><dd>${(client.goals || []).map((g) => `<span class="tag">${esc(g)}</span>`).join('') || '—'}</dd>
        <dt>Consent</dt><dd>${stageBadge(client.consent?.status || 'Not recorded')} ${client.consent?.date ? `<span class="small muted">${fmtDate(client.consent.date)}</span>` : ''}</dd>
        <dt>Risk profile</dt><dd>${stageBadge(client.riskProfile?.status || 'Not recorded')} ${client.riskProfile?.date ? `<span class="small muted">${fmtDate(client.riskProfile.date)}</span>` : ''}</dd>
      </dl>

      <h4 style="margin:20px 0 6px">Onboarding checklist — ${progress}%</h4>
      <p class="small muted" style="margin:0 0 8px">Proposed checklist. Steps record <b>status and date only</b> — documents and KYC are handled in the firm’s external systems.</p>
      <div class="progress" style="margin-bottom:10px" role="progressbar" aria-valuenow="${progress}"><i style="width:${progress}%"></i></div>
      <ul class="check-list">${ONBOARDING_STEPS.map((s) => {
        const st = client.onboarding?.[s.key] || { done: false };
        return `<li><input type="checkbox" data-step="${s.key}" ${st.done ? 'checked' : ''} ${canOnboard ? '' : 'disabled'} aria-label="${esc(s.label)}">
        <span class="${st.done ? 'done-label' : ''}">${esc(s.label)}${st.date ? ` <span class="small muted">· ${fmtDate(st.date)}</span>` : ''}</span></li>`;
      }).join('')}</ul>

      <h4 style="margin:22px 0 8px">Service engagements (${engagements.length})</h4>
      ${engagements.length ? `<ul class="mini-list">${engagements.map((e) => `
        <li><div class="grow"><b>${esc(serviceName(e.serviceId))}</b>
        <div class="row-sub">Updated ${fmtDate(e.updatedAt)}</div></div>${stageBadge(e.status)}</li>`).join('')}</ul>`
        : '<p class="muted small">No engagements yet.</p>'}

      <h4 style="margin:22px 0 8px">Open follow-ups (${tasks.filter((t) => t.status !== 'Done').length}) · Support (${tickets.length})</h4>
      ${[...tasks.slice(0, 5)].length ? `<ul class="mini-list">${tasks.slice(0, 5).map((t) => `<li><div class="grow">${esc(t.title)}<div class="row-sub">${fmtDate(t.dueDate)} · ${esc(t.status)}</div></div></li>`).join('')}</ul>` : '<p class="muted small">None.</p>'}

      ${auditFor.length ? `<h4 style="margin:22px 0 8px">Recent activity for this client</h4><ul class="timeline">${auditFor.map((a) => `<li><div>${esc(a.detail)}</div><div class="t-when">${fmtDate(a.ts)}</div></li>`).join('')}</ul>` : ''}
    </div>
    <div class="drawer-foot">
      ${ctx.can('task.edit') ? `<button class="btn primary" id="c-task">+ Follow-up</button>` : ''}
      ${canEdit ? `<button class="btn" id="c-engage">+ Engagement</button>` : ''}
      <button class="btn" data-drawer-close>Close</button>
    </div>`);

  const drawer = document.querySelector('#drawer');
  drawer.querySelectorAll('[data-step]').forEach((cb) => cb.addEventListener('change', () => {
    const key = cb.dataset.step;
    client.onboarding = client.onboarding || {};
    client.onboarding[key] = { done: cb.checked, date: cb.checked ? new Date().toISOString() : null };
    const stepLabel = ONBOARDING_STEPS.find((s) => s.key === key)?.label;
    if (key === 'consent') client.consent = { status: cb.checked ? 'Recorded' : 'Not recorded', date: cb.checked ? new Date().toISOString() : null };
    if (key === 'risk-profile') client.riskProfile = { status: cb.checked ? 'Recorded' : 'Not recorded', date: cb.checked ? new Date().toISOString() : null };
    if (onboardingProgress(client.onboarding) === 100 && client.status === 'Onboarding') client.status = 'Active';
    ctx.audit('onboarding.toggle', `${client.name}: “${stepLabel}” ${cb.checked ? 'done' : 'reopened'}`);
    ctx.persist(); openClientDrawer(ctx, id); ctx.refresh();
    ctx.toast(cb.checked ? 'Step marked complete.' : 'Step reopened.');
  }));
  drawer.querySelector('#c-task')?.addEventListener('click', () => { closeDrawer(); taskModal(ctx, { clientId: id }); });
  drawer.querySelector('#c-engage')?.addEventListener('click', () => engagementModal(ctx, client));
}

function engagementModal(ctx, client) {
  openModal({
    title: `New engagement — ${client.name}`,
    sub: 'Track which published AMPL division the firm is delivering for this client. Regulated execution stays in the relevant entity’s systems.',
    bodyHtml: `<div class="form-grid">
      <div class="field full"><label>Service</label><select name="serviceId">
        ${SERVICES.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
        </select></div>
      <div class="field full"><label>Status</label><select name="status">${ENGAGEMENT_STATUSES.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
    </div>`,
    onSubmit(data) {
      ctx.db.engagements.unshift({ id: nextId(ctx.db, 'engagement'), clientId: client.id, serviceId: data.serviceId, status: data.status, updatedAt: new Date().toISOString() });
      ctx.audit('engagement.create', `${client.name}: ${serviceName(data.serviceId)}`);
      ctx.persist(); openClientDrawer(ctx, client.id); ctx.refresh(); ctx.toast('Engagement added.');
    },
  });
}

// ===========================================================================
// TASKS / FOLLOW-UPS
// ===========================================================================
let taskFilter = { status: 'Open', query: '' };
export function renderTasks(ctx, root) {
  let tasks = ctx.db.tasks.filter((t) =>
    (taskFilter.status === 'All' || t.status === taskFilter.status) &&
    (!taskFilter.query || t.title.toLowerCase().includes(taskFilter.query.toLowerCase())));
  tasks = [...tasks].sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  root.innerHTML = `
    <div class="view-head"><div><h2>Follow-ups &amp; tasks</h2>
      <p>Calls, meetings, reviews and onboarding actions — the day-to-day work that keeps every enquiry moving from first conversation to long-term tracking.</p></div>
      <div class="spacer">${ctx.can('task.edit') ? `<button class="btn primary" id="new-task">+ New follow-up</button>` : ''}</div></div>
    ${!ctx.can('task.edit') ? lockNote('task editing is disabled') : ''}
    <div class="card">
      <div class="toolbar">
        <input type="search" id="tq" placeholder="Search tasks…" value="${esc(taskFilter.query)}" aria-label="Search tasks">
        ${['All', 'Open', 'In Progress', 'Done', 'Cancelled'].map((s) => `<button class="btn small ${taskFilter.status === s ? 'primary' : ''}" data-tstatus="${s}">${esc(s)}</button>`).join('')}
        <span class="tb-label">${tasks.length} tasks</span>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Task</th><th class="col-hide-sm">Linked to</th><th>Owner</th><th class="col-hide-sm">Priority</th><th>Status</th><th>Due</th><th></th></tr></thead>
        <tbody>${tasks.length ? tasks.map((t) => `
          <tr data-task="${t.id}" tabindex="0">
            <td><div class="row-title">${esc(t.title)}</div><div class="row-sub">${esc(t.type)} · <span class="mono">${t.id}</span></div></td>
            <td class="col-hide-sm">${esc(linkedName(ctx, t.leadId, t.clientId))}</td>
            <td>${esc(ctx.userName(t.ownerId))}</td>
            <td class="col-hide-sm">${stageBadge(t.priority)}</td><td>${stageBadge(t.status)}</td>
            <td>${fmtDate(t.dueDate)}<div>${dueText(t.dueDate)}</div></td>
            <td>${ctx.can('task.edit') && !['Done', 'Cancelled'].includes(t.status) ? `<button class="btn small primary" data-complete="${t.id}">Mark done</button>` : ''}</td>
          </tr>`).join('') : `<tr class="no-click"><td colspan="7">${emptyState('Nothing here', 'No tasks match this filter. Create one to get started.', ctx.can('task.edit') ? `<p style="margin-top:12px"><button class="btn small primary" id="empty-task">+ New follow-up</button></p>` : '')}</td></tr>`}
        </tbody></table></div>
    </div>`;
  root.querySelector('#tq')?.addEventListener('input', (e) => { taskFilter.query = e.target.value; renderTasks(ctx, root); root.querySelector('#tq')?.focus(); });
  root.querySelectorAll('[data-tstatus]').forEach((b) => b.addEventListener('click', () => { taskFilter.status = b.dataset.tstatus; renderTasks(ctx, root); }));
  root.querySelectorAll('[data-task]').forEach((tr) => {
    tr.addEventListener('click', (e) => { if (!e.target.closest('[data-complete]')) openTaskDrawer(ctx, tr.dataset.task); });
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openTaskDrawer(ctx, tr.dataset.task); });
  });
  root.querySelectorAll('[data-complete]').forEach((b) => b.addEventListener('click', () => {
    const t = ctx.db.tasks.find((x) => x.id === b.dataset.complete);
    t.status = 'Done';
    ctx.audit('task.done', t.title);
    ctx.persist(); ctx.refresh(); ctx.toast('Task marked done.');
  }));
  const openNew = () => taskModal(ctx);
  root.querySelector('#new-task')?.addEventListener('click', openNew);
  root.querySelector('#empty-task')?.addEventListener('click', openNew);
}

function taskModal(ctx, preset = {}) {
  const people = [...ctx.db.clients.map((c) => ({ v: `client:${c.id}`, l: `${c.name} (client)` })), ...ctx.db.leads.filter((l) => l.stage !== 'Converted').map((l) => ({ v: `lead:${l.id}`, l: `${l.name} (lead)` }))];
  const current = preset.clientId ? `client:${preset.clientId}` : preset.leadId ? `lead:${preset.leadId}` : '';
  openModal({
    title: 'New follow-up',
    sub: 'A call, meeting, review or onboarding action with an owner and a due date.',
    bodyHtml: `<div class="form-grid">
      <div class="field full"><label>Title *</label><input name="title" required placeholder="e.g. Call back about retirement plan"></div>
      <div class="field"><label>Type</label><select name="type">${['Follow-up', 'Call', 'Meeting', 'Review', 'Onboarding', 'Send Document'].map((t) => `<option>${esc(t)}</option>`).join('')}</select></div>
      <div class="field"><label>Linked to</label><select name="link"><option value="">— none —</option>${people.map((p) => `<option value="${p.v}" ${p.v === current ? 'selected' : ''}>${esc(p.l)}</option>`).join('')}</select></div>
      <div class="field"><label>Owner</label><select name="ownerId">${ownerOpts(ctx, ctx.me.id)}</select></div>
      <div class="field"><label>Priority</label><select name="priority">${TASK_PRIORITIES.map((p) => `<option>${esc(p)}</option>`).join('')}</select></div>
      <div class="field"><label>Due date *</label><input name="dueDate" type="date" required value="${new Date().toISOString().slice(0, 10)}"></div>
      <div class="field"><label>Status</label><select name="status">${TASK_STATUSES.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
      <div class="field full"><label>Notes</label><textarea name="notes" placeholder="Anything the owner should know…"></textarea></div>
    </div>`,
    submitLabel: 'Add follow-up',
    onSubmit(data, form) {
      const errors = validateTask(data);
      if (Object.keys(errors).length) { showErrors(form, errors); return false; }
      const [kind, pid] = (data.link || '').split(':');
      const rec = {
        id: nextId(ctx.db, 'task'), title: data.title.trim(), type: data.type,
        leadId: kind === 'lead' ? pid : '', clientId: kind === 'client' ? pid : '',
        ownerId: data.ownerId, priority: data.priority, status: data.status,
        dueDate: data.dueDate, notes: data.notes || '', createdAt: new Date().toISOString(),
      };
      ctx.db.tasks.unshift(rec);
      ctx.audit('task.create', rec.title);
      ctx.persist(); ctx.refresh(); ctx.toast('Follow-up created.');
    },
  });
}

export function openTaskDrawer(ctx, id) {
  const t = ctx.db.tasks.find((x) => x.id === id);
  if (!t) return;
  const canEdit = ctx.can('task.edit');
  openDrawer(`
    <div class="drawer-head"><div style="flex:1"><div class="mono">${t.id}</div><h3 style="font-size:18px">${esc(t.title)}</h3>
    <div class="row-sub">${esc(t.type)} · for ${esc(linkedName(ctx, t.leadId, t.clientId))}</div></div>
    <button class="btn small" data-drawer-close aria-label="Close">✕</button></div>
    <div class="drawer-body">
      ${canEdit ? `<form id="task-form">
        <div class="form-grid">
          <div class="field full"><label>Title</label><input name="title" value="${esc(t.title)}"></div>
          <div class="field"><label>Status</label><select name="status">${TASK_STATUSES.map((s) => `<option ${t.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
          <div class="field"><label>Priority</label><select name="priority">${TASK_PRIORITIES.map((p) => `<option ${t.priority === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
          <div class="field"><label>Owner</label><select name="ownerId">${ownerOpts(ctx, t.ownerId)}</select></div>
          <div class="field"><label>Due date</label><input name="dueDate" type="date" value="${esc(String(t.dueDate).slice(0, 10))}"></div>
          <div class="field full"><label>Notes</label><textarea name="notes">${esc(t.notes || '')}</textarea></div>
        </div>
        <p class="small muted">Created ${fmtDate(t.createdAt)} · ${dueText(t.dueDate)}</p>
      </form>` : `<p>${esc(t.title)}</p><p class="muted small">${esc(t.status)} · ${esc(t.priority)} priority · due ${fmtDate(t.dueDate)}</p>${lockNote('task editing is disabled')}`}
    </div>
    ${canEdit ? `<div class="drawer-foot"><button class="btn primary" id="t-save">Save changes</button><button class="btn" data-drawer-close>Close</button></div>` : ''}`);
  const drawer = document.querySelector('#drawer');
  drawer.querySelector('#t-save')?.addEventListener('click', () => {
    const data = Object.fromEntries(new FormData(drawer.querySelector('#task-form')).entries());
    const errors = validateTask(data);
    if (Object.keys(errors).length) { showErrors(drawer.querySelector('#task-form'), errors); return; }
    Object.assign(t, data);
    ctx.audit('task.edit', `${t.title} updated`);
    ctx.persist(); closeDrawer(); ctx.refresh(); ctx.toast('Task saved.');
  });
}

// ===========================================================================
// SERVICES
// ===========================================================================
export function renderServices(ctx, root) {
  const m = computeOverview(ctx.db);
  const engCount = (sid) => ctx.db.engagements.filter((e) => e.serviceId === sid).length;
  root.innerHTML = `
    <div class="view-head"><div><h2>Services</h2>
      <p>The divisions published at amplcapital.com — tracked here as <b>engagements</b> per client and <b>interests</b> per lead. Nothing here originates loans, places trades, or holds investments.</p></div></div>
    <div class="grid-3">
      ${SERVICES.map((s) => `
      <div class="card lift svc-card"><h3>${esc(s.name)}</h3><p class="card-sub">${esc(s.blurb)}</p>
        <div class="detail-grid" style="margin-top:0">
          <dt>Active engagements</dt><dd><b>${engCount(s.id)}</b></dd>
          <dt>Leads interested</dt><dd><b>${m.byService[s.id] || 0}</b></dd>
        </div>
        <a class="svc-link" href="https://amplcapital.com/${s.route}" target="_blank" rel="noopener">View on amplcapital.com ${icon('external', 13)}</a>
      </div>`).join('')}
    </div>
    <div class="grid-2">
      <div class="card"><h3>Leads by service interest</h3><p class="card-sub">Where enquiries are coming from, by published service.</p>
        ${barChart([...SERVICES.map((s) => ({ label: s.name, value: m.byService[s.id] || 0 })), { label: 'Not sure yet', value: m.byService.general || 0 }], { height: 308 })}</div>
      <div class="card svc-group"><h3>Group structure &amp; published registrations</h3>
        <p class="card-sub">As published in the amplcapital.com footer — the dashboard records engagements only; regulated activity, lending decisions, and holdings stay in each entity’s own systems.</p>
        <dl class="detail-grid" style="margin-top:0">
          <dt>AMPL Capital Limited</dt><dd>NBFC · CIN L65910MH1991PLC404531 · RBI B-13.02494 · BSE 539598 (AMPL)</dd>
          <dt>AMPL Asset Management</dt><dd>PMS INP000006101 · IA INA000019859 · AIF Cat II Invicto IN/AIF2/22-23/1069 · Cat III Validus IN/AIF3/22-23/1054</dd>
          <dt>AMPL Wealth Management</dt><dd>CIN U65929MH2018PTC316508</dd>
          <dt>AMPL Capital Advisors</dt><dd>CIN U70200MH2022PTC378498 · RERA A51900022993</dd>
        </dl>
        <div class="note-box">Identifiers above are reproduced from the public website footer. Confirm currency with the owner/regulators before any production compliance register — do not invent numbers.</div>
      </div>
    </div>`;
}

// ===========================================================================
// ONBOARDING QUEUE
// ===========================================================================
export function renderOnboarding(ctx, root) {
  const rows = ctx.db.clients
    .filter((c) => c.status !== 'Archived')
    .map((c) => ({ c, p: onboardingProgress(c.onboarding) }))
    .sort((a, b) => a.p - b.p);
  const needs = rows.filter((r) => r.p < 100);
  root.innerHTML = `
    <div class="view-head"><div><h2>Client onboarding</h2>
      <p>A proposed, status-only checklist per client: enquiry acknowledged → goals and risk profile recorded → consent recorded → documents verified <b>in external systems</b> → plan shared → first review scheduled.</p></div></div>
    <div class="note-box section-gap">${icon('lock', 13)} <b>Data-minimisation rule:</b> this queue records <i>that</i> a step happened and when — never PAN/Aadhaar numbers, bank details, or document copies. Those belong in the firm’s existing secure external systems.</div>
    <div class="card">
      ${needs.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Client</th><th>Progress</th><th>Next incomplete step</th><th class="col-hide-sm">Consent</th><th class="col-hide-sm">Risk profile</th><th></th></tr></thead>
        <tbody>${needs.map(({ c, p }) => {
          const next = ONBOARDING_STEPS.find((s) => !c.onboarding?.[s.key]?.done);
          return `<tr data-client="${c.id}" tabindex="0">
            <td><div class="row-title">${esc(c.name)}</div><div class="row-sub">${esc(c.city)} · ${esc(c.segment)}</div></td>
            <td style="min-width:140px"><div class="progress"><i style="width:${p}%"></i></div><div class="row-sub">${p}%</div></td>
            <td>${next ? esc(next.label) : 'Complete'}</td>
            <td class="col-hide-sm">${stageBadge(c.consent?.status || 'Not recorded')}</td>
            <td class="col-hide-sm">${stageBadge(c.riskProfile?.status || 'Not recorded')}</td>
            <td><button class="btn small" data-open-client="${c.id}">Open checklist</button></td></tr>`;
        }).join('')}</tbody></table></div>`
        : emptyState('All caught up', 'Every active client has completed the proposed onboarding checklist.')}
      ${rows.filter((r) => r.p === 100).length ? `<p class="small muted" style="margin:14px 0 0">Completed: ${rows.filter((r) => r.p === 100).map((r) => esc(r.c.name)).join(', ')}</p>` : ''}
    </div>`;
  root.querySelectorAll('[data-client]').forEach((tr) => tr.addEventListener('click', () => openClientDrawer(ctx, tr.dataset.client)));
  root.querySelectorAll('[data-open-client]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); openClientDrawer(ctx, b.dataset.openClient); }));
}

// ===========================================================================
// SUPPORT
// ===========================================================================
export function renderSupport(ctx, root) {
  const tickets = [...ctx.db.tickets].sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  root.innerHTML = `
    <div class="view-head"><div><h2>Support requests</h2>
      <p>Guidance requests logged from phone, email, office visits, WhatsApp and the website form. Staff guide clients through self-service steps (e.g. the AMPL Wealth app) — credentials are never handled or stored here.</p></div>
      <div class="spacer">${ctx.can('ticket.edit') ? `<button class="btn primary" id="new-ticket">+ New request</button>` : ''}</div></div>
    ${!ctx.can('ticket.edit') ? lockNote('ticket editing is disabled') : ''}
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>Request</th><th>Category</th><th class="col-hide-sm">Channel</th><th>Owner</th><th>Priority</th><th>Status</th><th>Due</th></tr></thead>
      <tbody>${tickets.length ? tickets.map((t) => `
        <tr data-ticket="${t.id}" tabindex="0">
          <td><div class="row-title">${esc(t.subject)}</div><div class="row-sub">${esc(t.clientName || linkedName(ctx, '', t.clientId))} · <span class="mono">${t.id}</span></div></td>
          <td>${esc(t.category)}</td><td class="col-hide-sm">${esc(t.channel)}</td><td>${esc(ctx.userName(t.ownerId))}</td>
          <td class="col-hide-sm">${stageBadge(t.priority)}</td><td>${stageBadge(t.status)}</td>
          <td>${fmtDate(t.dueDate)}<div>${dueText(t.dueDate)}</div></td>
        </tr>`).join('') : `<tr class="no-click"><td colspan="7">${emptyState('No support requests', 'Requests logged by the team will appear here.')}</td></tr>`}
      </tbody></table></div></div>`;
  root.querySelectorAll('[data-ticket]').forEach((tr) => {
    tr.addEventListener('click', () => openTicketDrawer(ctx, tr.dataset.ticket));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openTicketDrawer(ctx, tr.dataset.ticket); });
  });
  root.querySelector('#new-ticket')?.addEventListener('click', () => ticketModal(ctx));
}

function ticketModal(ctx) {
  openModal({
    title: 'New support request',
    sub: 'Log a guidance request. Resolution steps happen on external portals/systems.',
    bodyHtml: `<div class="form-grid">
      <div class="field full"><label>Subject *</label><input name="subject" required placeholder="e.g. Needs help downloading statement"></div>
      <div class="field"><label>Client name</label><input name="clientName" placeholder="Name as given"></div>
      <div class="field"><label>Category</label><select name="category">${schemaLists(ctx).ticketCategories.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><label>Channel</label><select name="channel">${['Phone', 'Email', 'Office Visit', 'Website Contact Form'].map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
      <div class="field"><label>Owner</label><select name="ownerId">${ownerOpts(ctx, ctx.me.id)}</select></div>
      <div class="field"><label>Priority</label><select name="priority">${TASK_PRIORITIES.map((p) => `<option>${esc(p)}</option>`).join('')}</select></div>
      <div class="field"><label>Due date</label><input name="dueDate" type="date" value="${new Date().toISOString().slice(0, 10)}"></div>
      <div class="field"><label>Status</label><select name="status">${TICKET_STATUSES.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
      <div class="field full"><label>Notes</label><textarea name="notes" placeholder="What was agreed? What is the client doing next?"></textarea></div>
    </div>`,
    submitLabel: 'Log request',
    onSubmit(data, form) {
      const errors = validateTicket(data);
      if (Object.keys(errors).length) { showErrors(form, errors); return false; }
      const rec = { id: nextId(ctx.db, 'ticket'), ...data, clientId: '', createdAt: new Date().toISOString() };
      ctx.db.tickets.unshift(rec);
      ctx.audit('ticket.create', `${rec.id}: ${rec.subject}`);
      ctx.persist(); ctx.refresh(); ctx.toast('Support request logged.');
    },
  });
}

export function openTicketDrawer(ctx, id) {
  const t = ctx.db.tickets.find((x) => x.id === id);
  if (!t) return;
  const canEdit = ctx.can('ticket.edit');
  openDrawer(`
    <div class="drawer-head"><div style="flex:1"><div class="mono">${t.id}</div><h3 style="font-size:18px">${esc(t.subject)}</h3>
    <div class="row-sub">${esc(t.clientName || '—')} · ${esc(t.category)} · via ${esc(t.channel)}</div></div>
    <button class="btn small" data-drawer-close aria-label="Close">✕</button></div>
    <div class="drawer-body">
      ${canEdit ? `<form id="ticket-form"><div class="form-grid">
        <div class="field"><label>Status</label><select name="status">${TICKET_STATUSES.map((s) => `<option ${t.status === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
        <div class="field"><label>Priority</label><select name="priority">${TASK_PRIORITIES.map((p) => `<option ${t.priority === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
        <div class="field"><label>Owner</label><select name="ownerId">${ownerOpts(ctx, t.ownerId)}</select></div>
        <div class="field"><label>Due date</label><input name="dueDate" type="date" value="${esc(String(t.dueDate).slice(0, 10))}"></div>
        <div class="field full"><label>Notes</label><textarea name="notes">${esc(t.notes || '')}</textarea></div>
      </div></form>` : `<span>${stageBadge(t.status)}</span> <span class="small muted">${esc(t.notes || '')}</span>${lockNote('ticket editing is disabled')}`}
    </div>
    ${canEdit ? `<div class="drawer-foot"><button class="btn primary" id="s-save">Save changes</button><button class="btn" data-drawer-close>Close</button></div>` : ''}`);
  const drawer = document.querySelector('#drawer');
  drawer.querySelector('#s-save')?.addEventListener('click', () => {
    const data = Object.fromEntries(new FormData(drawer.querySelector('#ticket-form')).entries());
    Object.assign(t, data);
    ctx.audit('ticket.edit', `${t.id} → ${t.status}`);
    ctx.persist(); closeDrawer(); ctx.refresh(); ctx.toast('Request saved.');
  });
}

// ===========================================================================
// REPORTS
// ===========================================================================
export function renderReports(ctx, root) {
  const m = computeOverview(ctx.db);
  const bySource = Object.fromEntries(LEAD_SOURCES.map((s) => [s, 0]));
  for (const l of ctx.db.leads) if (bySource[l.source] !== undefined) bySource[l.source] += 1;
  const bySegment = {};
  for (const c of ctx.db.clients) bySegment[c.segment] = (bySegment[c.segment] || 0) + 1;
  const taskRows = ctx.db.users.map((u) => {
    const mine = ctx.db.tasks.filter((t) => t.ownerId === u.id);
    return { Owner: u.name.replace(' (Demo)', ''), Role: u.role, Open: mine.filter((t) => ['Open', 'In Progress'].includes(t.status)).length, Overdue: mine.filter((t) => isOverdue(t)).length, Done: mine.filter((t) => t.status === 'Done').length };
  });

  root.innerHTML = `
    <div class="view-head"><div><h2>Reports &amp; exports</h2>
      <p>Calculated from the current demo records. Exports download real CSV files generated in your browser — open them in Excel/Sheets to verify.</p></div>
      <div class="spacer"><button class="btn" id="print-report">Print this page</button></div></div>
    <div class="grid-2">
      <div class="card"><h3>Enquiries by source</h3><p class="card-sub">Which doors are people walking through?</p>
        ${barChart(Object.entries(bySource).map(([label, value]) => ({ label, value })), { height: 300 })}</div>
      <div class="card"><h3>Clients by segment</h3><p class="card-sub">Proposed segment taxonomy (inferred from site + blog topics).</p>
        ${barChart(Object.entries(bySegment).map(([label, value]) => ({ label, value })), { height: 300 })}
      </div>
    </div>
    <div class="card section-gap"><h3>Workload by owner</h3><p class="card-sub">Open and overdue follow-ups per team member.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Owner</th><th class="col-hide-sm">Role</th><th>Open</th><th>Overdue</th><th>Done</th></tr></thead>
        <tbody>${taskRows.map((r) => `<tr class="no-click"><td class="row-title">${esc(r.Owner)}</td><td class="col-hide-sm">${esc(r.Role)}</td><td>${r.Open}</td><td>${r.Overdue ? `<span class="due-overdue">${r.Overdue}</span>` : '0'}</td><td>${r.Done}</td></tr>`).join('')}</tbody>
      </table></div>
    </div>
    <div class="card"><h3>Export data (CSV)</h3><p class="card-sub">Generated live from the records above. Demo data only — contains no sensitive identifiers by design.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn" data-export="leads">⬇ Leads CSV</button>
        <button class="btn" data-export="clients">⬇ Clients CSV</button>
        <button class="btn" data-export="tasks">⬇ Follow-ups CSV</button>
        <button class="btn" data-export="tickets">⬇ Support CSV</button>
        <button class="btn" data-export="pipeline">⬇ Pipeline summary CSV</button>
      </div>
      <p class="small muted" style="margin:12px 0 0">Conversion summary: ${m.converted} converted / ${m.lost} lost → ${m.conversionRate}% of decided enquiries.</p>
    </div>`;

  root.querySelector('#print-report')?.addEventListener('click', () => window.print());
  root.querySelectorAll('[data-export]').forEach((b) => b.addEventListener('click', () => {
    const kind = b.dataset.export;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'leads') download(`ample-leads-${stamp}.csv`, toCsv(['ID', 'Name', 'City', 'Phone', 'Email', 'Stage', 'Service interest', 'Goal', 'Source', 'Segment', 'Owner', 'Received'], ctx.db.leads.map((l) => ({ ID: l.id, Name: l.name, City: l.city, Phone: l.phone, Email: l.email, Stage: l.stage, 'Service interest': l.serviceInterest === 'general' ? 'Not sure yet' : serviceName(l.serviceInterest), Goal: l.goalType, Source: l.source, Segment: l.segment, Owner: ctx.userName(l.ownerId), Received: fmtDate(l.createdAt) }))));
    if (kind === 'clients') download(`ample-clients-${stamp}.csv`, toCsv(['ID', 'Name', 'City', 'Segment', 'Advisor', 'Status', 'Onboarding %', 'Consent', 'Risk profile', 'Goals'], ctx.db.clients.map((c) => ({ ID: c.id, Name: c.name, City: c.city, Segment: c.segment, Advisor: ctx.userName(c.ownerId), Status: c.status, 'Onboarding %': onboardingProgress(c.onboarding), Consent: c.consent?.status, 'Risk profile': c.riskProfile?.status, Goals: (c.goals || []).join('; ') }))));
    if (kind === 'tasks') download(`ample-followups-${stamp}.csv`, toCsv(['ID', 'Title', 'Type', 'Linked to', 'Owner', 'Priority', 'Status', 'Due'], ctx.db.tasks.map((t) => ({ ID: t.id, Title: t.title, Type: t.type, 'Linked to': linkedName(ctx, t.leadId, t.clientId), Owner: ctx.userName(t.ownerId), Priority: t.priority, Status: t.status, Due: fmtDate(t.dueDate) }))));
    if (kind === 'tickets') download(`ample-support-${stamp}.csv`, toCsv(['ID', 'Subject', 'Client', 'Category', 'Channel', 'Owner', 'Priority', 'Status', 'Due'], ctx.db.tickets.map((t) => ({ ID: t.id, Subject: t.subject, Client: t.clientName || linkedName(ctx, '', t.clientId), Category: t.category, Channel: t.channel, Owner: ctx.userName(t.ownerId), Priority: t.priority, Status: t.status, Due: fmtDate(t.dueDate) }))));
    if (kind === 'pipeline') download(`ample-pipeline-summary-${stamp}.csv`, toCsv(['Stage', 'Count'], LEAD_STAGES.map((s) => ({ Stage: s, Count: m.byStage[s] }))));
    ctx.audit('export', `${kind} CSV exported`);
    ctx.persist();
    ctx.toast('CSV downloaded.');
  }));
}

// ===========================================================================
// TEAM & SETTINGS
// ===========================================================================
export function renderTeam(ctx, root) {
  root.innerHTML = `
    <div class="view-head"><div><h2>Team &amp; access</h2>
      <p>Proposed roles for this dashboard. Switch the active user in the header to feel the difference — Viewers are read-only everywhere.</p></div></div>
    <div class="card section-gap"><div class="table-wrap"><table>
      <thead><tr><th>Team member</th><th>Role</th><th class="col-hide-sm">Title</th><th>Open follow-ups</th><th>Open support</th></tr></thead>
      <tbody>${ctx.db.users.map((u) => `
        <tr class="no-click"><td><span class="avatar ${u.role === 'Admin' ? '' : u.role === 'Viewer' ? 'slate' : 'navy'}" style="width:30px;height:30px;font-size:11px;display:inline-grid;vertical-align:middle;margin-right:8px">${esc(u.initials)}</span><span class="row-title">${esc(u.name.replace(' (Demo)', ''))}</span>${u.id === ctx.me.id ? ' <span class="badge b-plum">You</span>' : ''}</td>
        <td>${esc(u.role)}</td><td class="col-hide-sm">${esc(u.title)}</td>
        <td>${ctx.db.tasks.filter((t) => t.ownerId === u.id && ['Open', 'In Progress'].includes(t.status)).length}</td>
        <td>${ctx.db.tickets.filter((t) => t.ownerId === u.id && !['Resolved', 'Closed'].includes(t.status)).length}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="small muted">People shown are fictional demo users — they are not AMPL’s published leadership. Confirm the real dashboard users and roles with the owner before production.</p>
    </div>
    <div class="card"><h3>Permission matrix (proposed)</h3><p class="card-sub">Enforced in this demo UI. Production needs server-side enforcement too.</p>
      <div class="table-wrap"><table class="role-matrix">
        <thead><tr><th>Capability</th>${Object.keys(canRole ? { Admin: 1, Advisor: 1, Operations: 1, Viewer: 1 } : {}).map((r) => `<th>${r}</th>`).join('')}</tr></thead>
        <tbody>${[['Edit leads & pipeline', 'lead.edit'], ['Convert leads to clients', 'lead.convert'], ['Edit clients', 'client.edit'], ['Manage follow-ups', 'task.edit'], ['Manage support', 'ticket.edit'], ['Update onboarding checklist', 'onboarding.edit'], ['Export reports', 'export'], ['Settings & data wipe', 'data.wipe']].map(([label, action]) => `
          <tr class="no-click"><td>${esc(label)}</td>${['Admin', 'Advisor', 'Operations', 'Viewer'].map((r) => `<td class="${canRole(r, action) ? 'yes' : 'no'}">${canRole(r, action) ? '✓' : '—'}</td>`).join('')}</tr>`).join('')}
        </tbody></table></div>
    </div>`;
}

export function renderSettings(ctx, root) {
  const a = ctx.db.audit.slice(0, 40);
  const canWipe = ctx.can('data.wipe');
  const integrityIssues = checkIntegrity(ctx.db);
  root.innerHTML = `
    <div class="view-head"><div><h2>Settings &amp; audit</h2>
      <p>Data controls for this local demo and the audit trail of actions taken in it.</p></div></div>
    <div class="card section-gap"><h3>Data integrity check</h3>
      <p class="card-sub">Read-only checks over the current demo records: duplicate IDs, dangling links (tasks/tickets/engagements pointing at missing people), unknown stages/services, and ID counters that could collide.</p>
      ${integrityIssues.length
        ? `<ul class="mini-list">${integrityIssues.map((i) => `<li><span class="badge b-bad">Issue</span><div class="grow">${esc(i)}</div></li>`).join('')}</ul>`
        : `<p style="margin:0"><span class="badge b-ok">OK</span> <span class="muted">No integrity issues found in the current demo records.</span></p>`}
    </div>
    <div class="card section-gap"><h3>Company details (as published on amplcapital.com)</h3>
      <dl class="detail-grid" style="margin-top:4px">
        <dt>Registered Office</dt><dd>12th FLOOR, UNIT NO. 1216, C WING, ONE BKC, G Block, Bandra Kurla Complex, Bandra East, Mumbai, Maharashtra 400051</dd>
        <dt>Asset Management Office</dt><dd>306, B2, Shubham Centre, Cardinal Gracious Road, Chakala Andheri East Mumbai - 400099</dd>
        <dt>Phone</dt><dd>+91 99200 56391 · 022 68452001</dd>
        <dt>Email</dt><dd>info@amplcapital.com</dd>
      </dl>
      <p class="small muted" style="margin:0">Addresses reproduced verbatim from the public website footer/contact page. Detailed company information lives here in Settings — the sidebar carries only a minimal status line.</p>
    </div>
    <div class="grid-2">
      <div class="card"><h3>Data controls</h3><p class="card-sub">${ctx.serverMode ? 'Stored on the local API server (data/store.json) with versioned saves. Nothing leaves this machine in local-dev mode.' : 'Server API unreachable — currently storing in this browser only (localStorage fallback).'}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn" id="export-json">⬇ Export all demo data (JSON)</button>
          ${canWipe ? `<button class="btn danger" id="wipe">Reset demo data</button>` : ''}
        </div>
        ${!canWipe ? `<p style="margin-top:12px">${lockNote('data reset requires the Admin role')}</p>` : '<p class="small muted" style="margin-top:12px">Reset reseeds the fictional demo records and clears the audit trail.</p>'}
        <h4 style="margin:20px 0 8px">About this build</h4>
        <dl class="detail-grid" style="margin-top:0">
          <dt>Data</dt><dd>Fictional demo records (example.com emails, masked phones)</dd>
          <dt>Backend</dt><dd>${ctx.serverMode ? 'Local API server + JSON file store (data/store.json)' : 'Unavailable — localStorage fallback active'}</dd>
          <dt>Integrations</dt><dd>None. No connection to amplcapital.com, the AMPL Wealth app, or any lending/portfolio system</dd>
          <dt>Compliance</dt><dd><b>Not</b> approved for regulated activity. Read docs/PRODUCT_ARCHITECTURE.md before any production use</dd>
        </dl>
      </div>
      <div class="card"><h3>Audit trail</h3><p class="card-sub">Latest ${a.length} events${ctx.serverMode ? ' (server-backed store)' : ' recorded in this browser'}.</p>
        ${a.length ? `<ul class="timeline">${a.map((x) => `<li><div>${esc(x.detail)}</div><div class="t-when">${fmtDate(x.ts)} · ${esc(ctx.userName(x.actor))} · <span class="mono">${esc(x.action)}</span></div></li>`).join('')}</ul>` : emptyState('No events yet', 'Actions performed in the dashboard will be listed here.')}
      </div>
    </div>`;
  root.querySelector('#export-json')?.addEventListener('click', () => {
    download('ample-dashboard-demo-export.json', JSON.stringify(ctx.db, null, 2), 'application/json');
    ctx.toast('Demo data exported as JSON.');
  });
  root.querySelector('#wipe')?.addEventListener('click', () => {
    openModal({
      title: 'Reset demo data?',
      sub: 'All demo records and the audit trail will be replaced with the original fictional seed.',
      bodyHtml: '<p class="muted">This only affects this browser’s local demo copy.</p>',
      submitLabel: 'Yes, reset demo data',
      onSubmit() { ctx.resetAll(); ctx.toast('Demo data reset.'); },
    });
  });
}

// ===========================================================================
// IMPORT CENTRE
// ===========================================================================
let importDraft = null; // {filename, format, headers, rows, warnings, dataBase64}
let importHistoryCache = [];

const IMPORT_TARGETS = [
  { kind: 'leads', label: 'Leads / Enquiries' },
  { kind: 'clients', label: 'Clients' },
  { kind: 'tasks', label: 'Tasks / Follow-ups' },
  { kind: 'tickets', label: 'Support requests' },
  { kind: 'records', label: 'Generic records (custom type)' },
];

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] || '');
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function mappingOptions(kind, current) {
  const fields = TARGET_FIELDS[kind] || [];
  let opts = `<option value="">— ignore —</option>`;
  for (const f of fields) opts += `<option value="${esc(f.key)}" ${current === f.key ? 'selected' : ''}>${esc(f.label)}${f.required ? ' *' : ''}</option>`;
  return opts;
}

function previewComputation(ctx, draft, kind, mapping) {
  let valid = 0, duplicates = 0;
  const rowStates = draft.rows.slice(0, 8).map((row, idx) => {
    if (kind === 'records') return { idx, errors: [], dup: false };
    const { obj, errors } = transformRow(kind, draft.headers, row, mapping, ctx.db.users);
    const dup = findDuplicate(ctx.db[kind] || [], kind, obj);
    if (!errors.length && !dup) valid++;
    if (dup) duplicates++;
    return { idx, errors, dup: dup ? dup.id : null };
  });
  // Full-file quick counts (errors/duplicates across ALL rows, cheap at demo scale)
  let totalErrors = 0, totalDups = 0;
  if (kind !== 'records') {
    for (const row of draft.rows) {
      const { obj, errors } = transformRow(kind, draft.headers, row, mapping, ctx.db.users);
      if (errors.length) totalErrors++;
      else if (findDuplicate(ctx.db[kind] || [], kind, obj)) totalDups++;
    }
  }
  return { rowStates, valid, duplicates, totalErrors, totalDups };
}

export function renderImport(ctx, root) {
  const canImport = ctx.can('lead.edit') || ctx.can('client.edit');
  root.innerHTML = `
    <div class="view-head"><div><h2>Import Centre</h2>
      <p>Ingest AMPL’s own CSV, XLSX or JSON files (and document files as records): parse → map columns → preview with validation &amp; duplicate checks → commit safely. Imports never silently overwrite — duplicates are skipped or explicitly updated, every batch keeps provenance, and committed batches can be rolled back.</p></div>
      <div class="spacer"><button class="btn" id="imp-sample">⬇ Sample leads CSV</button></div></div>
    ${!ctx.serverMode ? `<div class="lock-note" role="note"><span class="inline-icon" aria-hidden="true">${icon('alert', 14)}</span><span>The API server is unreachable, so imports are disabled (parsing/validation run server-side). Start the app with <b>npm start</b> instead of serving files statically.</span></div>` : ''}
    ${!canImport ? lockNote('imports require an editor role') : ''}
    <div class="card section-gap">
      <h3>1 · File and target</h3>
      <p class="card-sub">Parsed and validated on the server before anything is written. The raw file is retained with the batch (retention is configured under Configuration).</p>
      <div id="imp-drop" class="imp-drop ${ctx.serverMode && canImport ? '' : 'disabled'}" tabindex="0" role="button" aria-label="Upload a file. Drag and drop a CSV, XLSX or JSON file here, or press Enter to browse.">
        <span class="imp-drop-icon" aria-hidden="true">${icon('download', 22)}</span>
        <div class="imp-drop-title">Drag and drop your file</div>
        <div class="imp-drop-sub">CSV, XLSX or JSON · Maximum 15 MB</div>
        <button type="button" class="btn small" id="imp-browse" ${ctx.serverMode && canImport ? '' : 'disabled'}>Browse files</button>
        <input type="file" id="imp-file" class="vh" accept=".csv,.xlsx,.json" tabindex="-1" aria-label="Choose CSV, XLSX or JSON file">
        <div id="imp-fileinfo" class="imp-fileinfo" role="status"></div>
      </div>
      <div class="imp-target-row">
        <div class="field imp-target-field">
          <label for="imp-target">Target record type</label>
          <select id="imp-target" ${ctx.serverMode && canImport ? '' : 'disabled'}>
            ${IMPORT_TARGETS.map((t) => `<option value="${t.kind}">${esc(t.label)}</option>`).join('')}
          </select>
        </div>
        <div id="imp-recordtype" class="imp-recordtype"></div>
      </div>
      <div id="imp-mapping"></div>
      <div id="imp-preview"></div>
      <div id="imp-actions"></div>
      <div id="imp-result"></div>
    </div>
    <div class="card"><h3>Import history</h3>
      <p class="card-sub">Every committed batch with provenance. Rollback removes records created by that batch and restores before-images of updated records (Admin only).</p>
      <div id="imp-history">${emptyState('Loading history…', '')}</div>
    </div>`;

  const q = (s) => root.querySelector(s);
  const targetKind = () => q('#imp-target')?.value || 'leads';
  const currentMapping = () => importDraft ? importDraft.headers.map((_, i) => q(`#imp-map-${i}`)?.value || null) : [];

  function renderMappingAndPreview() {
    if (!importDraft) { q('#imp-mapping').innerHTML = ''; q('#imp-preview').innerHTML = ''; q('#imp-actions').innerHTML = ''; return; }
    const kind = targetKind();
    const suggested = autoMap(importDraft.headers, kind);
    const fields = TARGET_FIELDS[kind] || [];
    q('#imp-recordtype').innerHTML = kind === 'records'
      ? `<div class="field" style="max-width:340px"><label for="imp-rectype">Record type name</label><input id="imp-rectype" placeholder="e.g. Loan Application" value="Imported"></div>` : '';
    q('#imp-mapping').innerHTML = `
      <h4 style="margin:14px 0 8px">2 · Map columns</h4>
      <p class="small muted">Auto-suggested from header names — adjust anything. For generic records you may also capture any column as a named field.</p>
      <div class="table-wrap"><table><thead><tr><th>File column</th><th>Sample value</th><th>Maps to</th></tr></thead>
      <tbody>${importDraft.headers.map((h, i) => `
        <tr class="no-click"><td class="row-title">${esc(h)}</td><td>${esc(importDraft.rows[0]?.[i] || '')}</td>
        <td><select id="imp-map-${i}" aria-label="Mapping for ${esc(h)}">${mappingOptions(kind, null)}
          ${kind === 'records' ? `<option value="field:${esc(h)}">Capture as field “${esc(h)}”</option>` : ''}
        </select></td></tr>`).join('')}
      </tbody></table></div>
      ${importDraft.warnings?.length ? `<p class="small muted">${icon('alert', 13)} ${importDraft.warnings.map(esc).join(' ')}</p>` : ''}`;
    // apply suggestions
    importDraft.headers.forEach((_, i) => {
      const sel = q(`#imp-map-${i}`);
      if (sel && suggested[i]) sel.value = suggested[i];
    });
    importDraft.headers.forEach((_, i) => q(`#imp-map-${i}`)?.addEventListener('change', renderPreview));
    renderPreview();
  }

  function renderPreview() {
    if (!importDraft) return;
    const kind = targetKind();
    const mapping = currentMapping();
    const comp = previewComputation(ctx, importDraft, kind, mapping);
    q('#imp-preview').innerHTML = `
      <h4 style="margin:16px 0 8px">3 · Preview &amp; data-quality check</h4>
      <p class="small muted">${importDraft.rows.length} data rows · ${comp.totalErrors} with validation errors · ${comp.totalDups} matching existing records (duplicates) · mode below decides how duplicates are handled. Nothing is written yet.</p>
      <div class="table-wrap"><table><thead><tr><th>Row</th>${importDraft.headers.slice(0, 5).map((h) => `<th>${esc(h)}</th>`).join('')}<th>Check</th></tr></thead>
      <tbody>${comp.rowStates.map((rs) => `
        <tr class="no-click"><td class="mono">${rs.idx + 2}</td>${importDraft.rows[rs.idx].slice(0, 5).map((c) => `<td>${esc(String(c).slice(0, 40))}</td>`).join('')}
        <td>${rs.errors.length ? `<span class="badge b-bad">${esc(rs.errors[0])}</span>` : rs.dup ? `<span class="badge b-warn">Duplicate of ${esc(rs.dup)}</span>` : `<span class="badge b-ok">OK</span>`}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="toolbar" style="margin-top:14px" role="radiogroup" aria-label="Duplicate handling">
        <label class="small"><input type="radio" name="imp-mode" value="skip" checked> Skip duplicates (default — never overwrite)</label>
        <label class="small"><input type="radio" name="imp-mode" value="update"> Update matching records (explicit; before-images kept for rollback)</label>
      </div>`;
    q('#imp-actions').innerHTML = `<button class="btn primary" id="imp-commit" ${ctx.serverMode && canImport ? '' : 'disabled'}>Commit import (${importDraft.rows.length} rows)</button>
      <span class="small muted"> Server re-validates every row; invalid rows are rejected and reported, never partially guessed.</span>`;
    q('#imp-commit')?.addEventListener('click', commitImport);
  }

  async function commitImport() {
    const kind = targetKind();
    const mode = root.querySelector('input[name="imp-mode"]:checked')?.value || 'skip';
    const recordType = q('#imp-rectype')?.value || 'Imported';
    q('#imp-result').innerHTML = `<p class="small muted">Committing…</p>`;
    try {
      const res = await ctx.api.commitImport({
        filename: importDraft.filename, dataBase64: importDraft.dataBase64,
        targetType: kind, recordType, mapping: currentMapping(), mode,
      });
      const resultHtml = `<div class="note-box" role="status"><b>Batch ${esc(res.batchId)} committed:</b> ${res.created} created · ${res.updated} updated · ${res.skipped} skipped (duplicates) · ${res.errors.length} row errors.
        ${res.errors.length ? `<div style="margin-top:8px">${res.errors.slice(0, 15).map((e) => `<div>Row ${e.row}: ${esc(e.message)}</div>`).join('')}</div>` : ''}
        ${res.rawFile ? `<div class="small" style="margin-top:6px">Raw file stored: ${esc(res.rawFile.storedName)} (${esc(res.rawFile.bytes)} bytes, sha256 ${esc(String(res.rawFile.sha256).slice(0, 12))}…)</div>` : ''}</div>`;
      ctx.audit('import.commit', `${importDraft.filename} → ${kind} (${res.batchId})`);
      await ctx.reloadState(); // re-renders this view; result painted after
      q('#imp-result').innerHTML = resultHtml;
      loadHistory();
      ctx.toast('Import committed.');
    } catch (e) {
      q('#imp-result').innerHTML = `<div class="lock-note" role="alert"><span class="inline-icon">${icon('alert', 14)}</span><span>${esc(e.message)}</span></div>`;
    }
  }

  async function loadHistory() {
    const box = q('#imp-history');
    if (!box) return;
    try {
      const { imports } = await ctx.api.listImports();
      importHistoryCache = imports;
      box.innerHTML = imports.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Batch</th><th>File</th><th>Target</th><th>Result</th><th class="col-hide-sm">Uploader</th><th>Status</th><th></th></tr></thead>
        <tbody>${imports.map((b) => `
          <tr class="no-click"><td class="mono">${esc(b.id)}</td><td><div class="row-title">${esc(b.filename)}</div><div class="row-sub">${fmtDate(b.ts)} · ${esc(b.format || '')}</div></td>
          <td>${esc(b.targetType)}${b.recordType ? ` (${esc(b.recordType)})` : ''}</td>
          <td>${b.created.length} created · ${b.updated.length} updated · ${b.skipped.length} skipped · ${b.errors.length} errors</td>
          <td class="col-hide-sm">${esc(ctx.userName(b.uploader))}</td><td>${stageBadge(b.status === 'rolled-back' ? 'Closed' : 'Active')}</td>
          <td>${b.status !== 'rolled-back' && ctx.can('settings.edit') ? `<button class="btn small danger" data-rollback="${b.id}">Roll back</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : emptyState('No imports yet', 'Committed batches will appear here with full provenance.');
      box.querySelectorAll('[data-rollback]').forEach((btn) => btn.addEventListener('click', () => {
        const batch = imports.find((x) => x.id === btn.dataset.rollback);
        openModal({
          title: `Roll back ${batch.id}?`,
          sub: `${batch.filename}: removes ${batch.created.length} created record(s) and restores ${batch.beforeImages?.length || 0} updated record(s). This cannot be undone.`,
          bodyHtml: '<p class="muted">The batch record itself is kept (marked rolled-back) for audit.</p>',
          submitLabel: 'Roll back batch',
          onSubmit: async () => {
            try {
              const res = await ctx.api.rollbackImport(batch.id);
              ctx.audit('import.rollback', `${batch.id}: ${res.removed} removed, ${res.restored} restored`);
              await ctx.reloadState();
              loadHistory();
              ctx.toast('Batch rolled back.');
            } catch (e) { ctx.toast(e.message, 'err'); return false; }
          },
        });
      }));
    } catch {
      box.innerHTML = emptyState('History unavailable', 'The API server could not be reached.');
    }
  }

  async function handleImportFile(file) {
    if (!file) return;
    const drop = q('#imp-drop');
    drop?.classList.add('has-file');
    q('#imp-fileinfo').textContent = `Parsing ${file.name}…`;
    try {
      const dataBase64 = await fileToBase64(file);
      const parsed = await ctx.api.parseFile(file.name, dataBase64);
      importDraft = { filename: file.name, dataBase64, ...parsed };
      q('#imp-fileinfo').textContent = `${file.name} · ${(file.size / 1024).toFixed(1)} KB · ${parsed.format.toUpperCase()} · ${parsed.headers.length} columns · ${parsed.rows.length} rows`;
      q('#imp-result').innerHTML = '';
      renderMappingAndPreview();
    } catch (err) {
      q('#imp-fileinfo').textContent = '';
      drop?.classList.remove('has-file');
      q('#imp-result').innerHTML = `<div class="lock-note" role="alert"><span class="inline-icon">${icon('alert', 14)}</span><span>${esc(err.message)}</span></div>`;
    }
  }
  q('#imp-file')?.addEventListener('change', (e) => handleImportFile(e.target.files?.[0]));
  // Dropzone interactions: click/keyboard opens the picker; drag-over is
  // highlighted; drop hands the first file to the same parse pipeline.
  const dropEl = q('#imp-drop');
  const openPicker = () => { if (ctx.serverMode && canImport) q('#imp-file')?.click(); };
  q('#imp-browse')?.addEventListener('click', (e) => { e.stopPropagation(); openPicker(); });
  dropEl?.addEventListener('click', () => openPicker());
  dropEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(); }
  });
  ['dragenter', 'dragover'].forEach((ev) => dropEl?.addEventListener(ev, (e) => {
    e.preventDefault();
    if (ctx.serverMode && canImport) dropEl.classList.add('drag-over');
  }));
  ['dragleave', 'drop'].forEach((ev) => dropEl?.addEventListener(ev, (e) => {
    e.preventDefault();
    dropEl.classList.remove('drag-over');
  }));
  dropEl?.addEventListener('drop', (e) => {
    if (!ctx.serverMode || !canImport) return;
    handleImportFile(e.dataTransfer?.files?.[0]);
  });
  q('#imp-target')?.addEventListener('change', renderMappingAndPreview);
  q('#imp-sample')?.addEventListener('click', () => {
    const sample = 'Full Name,Email,Phone,City,Service Interest,Goal,Source,Segment,Notes\nAarav Mehta,aarav.mehta@example.com,+91 98765 43210,Mumbai,Wealth Management,Home Purchase,Website Contact Form,Investor — India,Sample row — safe to import or delete.\n';
    download('ampl-sample-leads.csv', sample);
    ctx.toast('Sample CSV downloaded — edit the rows, then import it here.');
  });
  loadHistory();
}

export function openRecordDrawer(ctx, id) {
  const rec = (ctx.db.records || []).find((r) => r.id === id);
  if (!rec) return;
  const sensitive = sensitiveKeysOf(ctx);
  const canEdit = ctx.can('client.edit');
  const fieldRows = Object.entries(rec.fields || {}).map(([k, v]) => `
    <dt>${esc(k)}${sensitive.has(k) ? ' ' + icon('lock', 12) : ''}</dt><dd>${sensitive.has(k) ? '<span class="muted">Hidden field (restricted) — value not shown</span>' : esc(v)}</dd>`).join('');
  openDrawer(`
    <div class="drawer-head"><div style="flex:1"><div class="mono">${rec.id} · ${esc(rec.type)}</div><h3>${esc(rec.title)}</h3>
    <div class="row-sub">Created ${fmtDate(rec.createdAt)}${rec.ownerId ? ` · ${esc(ctx.userName(rec.ownerId))}` : ''}</div></div>
    <button class="btn small" data-drawer-close aria-label="Close">✕</button></div>
    <div class="drawer-body">
      ${stageBadge(rec.status || 'Recorded')}
      <dl class="detail-grid">${fieldRows || '<dt>Fields</dt><dd class="muted">No captured fields.</dd>'}</dl>
      <h4 style="margin:18px 0 6px">Tags</h4>
      <p>${(rec.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('') || '<span class="muted small">No tags.</span>'}</p>
      ${canEdit ? `<div class="field"><label for="rec-tag">Add tag</label><input id="rec-tag" placeholder="e.g. onboarding-2026"></div>` : ''}
      ${rec.provenance ? `<h4 style="margin:18px 0 6px">Provenance</h4>
      <dl class="detail-grid">
        <dt>Source file</dt><dd>${esc(rec.provenance.sourceFile || '—')}</dd>
        <dt>Import batch</dt><dd><span class="mono">${esc(rec.provenance.batchId || '—')}</span></dd>
        <dt>Imported at</dt><dd>${fmtDate(rec.provenance.importedAt)}</dd>
        <dt>Uploaded by</dt><dd>${esc(ctx.userName(rec.provenance.uploader))}</dd>
        <dt>Column mapping</dt><dd class="small">${esc(Object.entries(rec.provenance.mapping || {}).map(([k, v]) => `${k} → ${v || 'ignored'}`).join('; '))}</dd>
      </dl>` : '<p class="muted small">Created manually (no import provenance).</p>'}
    </div>
    <div class="drawer-foot">
      ${canEdit ? `<button class="btn primary" id="rec-save-tag">Save tag</button>` : ''}
      ${ctx.can('settings.edit') ? `<button class="btn danger" id="rec-delete">Delete record</button>` : ''}
      <button class="btn" data-drawer-close>Close</button>
    </div>`);
  const drawer = document.querySelector('#drawer');
  drawer.querySelector('#rec-save-tag')?.addEventListener('click', async () => {
    const tag = drawer.querySelector('#rec-tag')?.value.trim();
    if (!tag) return;
    try {
      await ctx.api.patchEntity('records', rec.id, { tagsAdd: [tag] });
      ctx.audit('record.tag', `${rec.id} +${tag}`);
      await ctx.reloadState();
      openRecordDrawer(ctx, id);
      ctx.toast('Tag added.');
    } catch (e) { ctx.toast(e.message, 'err'); }
  });
  drawer.querySelector('#rec-delete')?.addEventListener('click', () => {
    openModal({
      title: `Delete ${rec.id}?`, sub: 'This permanently deletes this generic record. Typed entities (leads/clients/etc.) cannot be deleted here.',
      bodyHtml: '<p class="muted">The deletion is recorded in the audit trail.</p>', submitLabel: 'Delete record',
      onSubmit: async () => {
        try {
          await ctx.api.deleteEntity('records', rec.id);
          ctx.audit('record.delete', `${rec.id} deleted`);
          closeDrawer();
          await ctx.reloadState();
          ctx.toast('Record deleted.');
        } catch (e) { ctx.toast(e.message, 'err'); return false; }
      },
    });
  });
}

// ===========================================================================
// GLOBAL SEARCH
// ===========================================================================
let searchState = { q: '', type: 'all', page: 1, results: [], total: 0, pages: 1, selected: new Set(), saved: [] };
try { searchState.saved = JSON.parse(localStorage.getItem('ampl-saved-views') || '[]'); } catch { searchState.saved = []; }
const persistSavedViews = () => { try { localStorage.setItem('ampl-saved-views', JSON.stringify(searchState.saved)); } catch {} };

function localSearch(ctx, q, type) {
  const s = q.trim().toLowerCase();
  const sensitive = sensitiveKeysOf(ctx);
  const out = [];
  const match = (...parts) => !s || parts.filter(Boolean).join(' ').toLowerCase().includes(s);
  if (type === 'all' || type === 'leads') for (const e of ctx.db.leads) if (match(e.name, e.id, e.city, e.email)) out.push({ kind: 'leads', id: e.id, title: e.name, subtitle: `${e.city || ''} · ${e.stage}`, status: e.stage, ownerId: e.ownerId });
  if (type === 'all' || type === 'clients') for (const e of ctx.db.clients) if (match(e.name, e.id, e.city, e.email)) out.push({ kind: 'clients', id: e.id, title: e.name, subtitle: `${e.city || ''} · ${e.segment}`, status: e.status, ownerId: e.ownerId });
  if (type === 'all' || type === 'tasks') for (const e of ctx.db.tasks) if (match(e.title, e.id, e.type)) out.push({ kind: 'tasks', id: e.id, title: e.title, subtitle: e.type, status: e.status, ownerId: e.ownerId });
  if (type === 'all' || type === 'tickets') for (const e of ctx.db.tickets) if (match(e.subject, e.id, e.clientName)) out.push({ kind: 'tickets', id: e.id, title: e.subject, subtitle: e.clientName, status: e.status, ownerId: e.ownerId });
  if (type === 'all' || type === 'records') for (const e of ctx.db.records || []) {
    const safe = Object.fromEntries(Object.entries(e.fields || {}).filter(([k]) => !sensitive.has(k)));
    if (match(e.title, e.type, e.id, ...Object.values(safe), ...(e.tags || []))) out.push({ kind: 'records', id: e.id, title: e.title, subtitle: e.type, status: e.status || '', ownerId: e.ownerId || '', fields: safe, tags: e.tags || [], provenance: e.provenance });
  }
  return out;
}

export function renderSearch(ctx, root) {
  const canEdit = ctx.can('task.edit') || ctx.can('lead.edit') || ctx.can('client.edit');
  root.innerHTML = `
    <div class="view-head"><div><h2>Global Search</h2>
      <p>One search across leads, clients, tasks, support requests and every imported record. Fields marked restricted in Configuration are never searched or shown.</p></div></div>
    <div id="gs-saved" class="gs-saved"></div>
    <div class="card gs-shell">
      <div class="gs-toolbar">
        <div class="gs-query-row">
          <input type="search" id="gs-q" class="gs-input" placeholder="Search records…" value="${esc(searchState.q)}" aria-label="Global search query">
          <button class="btn gs-export" id="gs-export">Export CSV</button>
        </div>
        <div class="gs-filter-row">
          <select id="gs-type" class="gs-input" aria-label="Filter by type">
            ${[['all', 'All types'], ['leads', 'Leads'], ['clients', 'Clients'], ['tasks', 'Tasks'], ['tickets', 'Support'], ['records', 'Records']].map(([v, l]) => `<option value="${v}" ${searchState.type === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <button class="btn gs-save" id="gs-save-view">Save view</button>
          <span class="tb-label gs-count" id="gs-count"></span>
        </div>
      </div>
      <div id="gs-bulk" class="gs-bulk" ${canEdit ? '' : 'hidden'}>
        <div class="gs-section-label">Bulk actions <span class="gs-sel-note">· <span id="gs-sel-count">0</span> selected</span></div>
        <div class="gs-bulk-row">
          <select id="gs-owner" class="gs-input" aria-label="Bulk assign owner">${ownerOpts(ctx, '')}</select>
          <button class="btn" id="gs-assign">Assign owner</button>
        </div>
        <div class="gs-bulk-row">
          <input id="gs-tag" class="gs-input" placeholder="Tag to add" aria-label="Tag to add">
          <button class="btn" id="gs-addtag">Add tag</button>
        </div>
      </div>
      <div id="gs-results" class="gs-results">${emptyState('No query yet', 'Enter at least two characters to search across records.')}</div>
      <div id="gs-pagination" class="gs-pagination hidden">
        <button class="btn small" id="gs-prev">← Prev</button><span class="tb-label" id="gs-pageinfo"></span><button class="btn small" id="gs-next">Next →</button>
      </div>
    </div>`;

  const q = (s) => root.querySelector(s);
  const PAGE = 25;
  let debounce = null;

  const KIND_LABEL = { leads: 'Lead', clients: 'Client', tasks: 'Task', tickets: 'Support', records: 'Record' };
  const openResult = (r) => {
    if (r.kind === 'leads') openLeadDrawer(ctx, r.id);
    else if (r.kind === 'clients') openClientDrawer(ctx, r.id);
    else if (r.kind === 'tasks') openTaskDrawer(ctx, r.id);
    else if (r.kind === 'tickets') openTicketDrawer(ctx, r.id);
    else openRecordDrawer(ctx, r.id);
  };

  async function runSearch() {
    searchState.q = q('#gs-q').value;
    searchState.type = q('#gs-type').value;
    let results;
    if (ctx.serverMode && searchState.q.trim().length >= 2) {
      try {
        const res = await ctx.api.searchAll(searchState.q, searchState.type, searchState.page, PAGE);
        results = res.results; searchState.total = res.total; searchState.pages = res.pages;
      } catch { results = localSearch(ctx, searchState.q, searchState.type); }
    } else if (searchState.q.trim().length >= 2) {
      results = localSearch(ctx, searchState.q, searchState.type);
      searchState.total = results.length;
      searchState.pages = Math.max(1, Math.ceil(results.length / PAGE));
      results = results.slice((searchState.page - 1) * PAGE, searchState.page * PAGE);
    } else { results = []; searchState.total = 0; searchState.pages = 1; }
    searchState.results = results;
    searchState.selected = new Set([...searchState.selected].filter((k) => results.some((r) => `${r.kind}:${r.id}` === k)));
    q('#gs-count').textContent = searchState.q.trim() ? `${searchState.total} result(s)` : '';
    q('#gs-pageinfo').textContent = `Page ${searchState.page} of ${searchState.pages}`;
    // Pagination exists only when there are results to page through.
    const pag = q('#gs-pagination');
    if (pag) {
      const showPag = searchState.total > 0 && !!searchState.q.trim();
      pag.classList.toggle('hidden', !showPag);
      const prevBtn = q('#gs-prev'), nextBtn = q('#gs-next');
      if (prevBtn) prevBtn.disabled = searchState.page <= 1;
      if (nextBtn) nextBtn.disabled = searchState.page >= searchState.pages;
    }
    q('#gs-sel-count').textContent = searchState.selected.size;
    q('#gs-results').innerHTML = !searchState.q.trim()
      ? emptyState('No query yet', 'Enter at least two characters to search across records.')
      : results.length ? `<div class="table-wrap"><table>
          <thead><tr><th style="width:36px"><span class="vh">Select</span></th><th>Type</th><th>Title</th><th class="col-hide-sm">Detail</th><th>Status</th><th>Owner</th></tr></thead>
          <tbody>${results.map((r) => `
            <tr data-kind="${r.kind}" data-id="${r.id}" tabindex="0">
              <td><input type="checkbox" data-sel="${r.kind}:${r.id}" ${searchState.selected.has(`${r.kind}:${r.id}`) ? 'checked' : ''} aria-label="Select ${esc(r.title)}"></td>
              <td><span class="badge b-plum">${esc(KIND_LABEL[r.kind] || r.kind)}</span></td>
              <td><div class="row-title">${esc(r.title)}</div><div class="row-sub mono">${esc(r.id)}</div></td>
              <td class="col-hide-sm">${esc(r.subtitle || '')}</td><td>${r.status ? stageBadge(r.status) : ''}</td><td>${esc(ctx.userName(r.ownerId) || '—')}</td>
            </tr>`).join('')}
          </tbody></table></div>`
        : emptyState('No matching records', `Nothing matches “${searchState.q}”${searchState.type !== 'all' ? ' in this type' : ''}. Try fewer characters or a different filter.`);
    root.querySelectorAll('[data-sel]').forEach((cb) => cb.addEventListener('change', () => {
      cb.checked ? searchState.selected.add(cb.dataset.sel) : searchState.selected.delete(cb.dataset.sel);
      q('#gs-sel-count').textContent = searchState.selected.size;
    }));
    root.querySelectorAll('#gs-results tbody tr').forEach((tr) => {
      tr.addEventListener('click', (e) => { if (!e.target.closest('[data-sel]')) openResult({ kind: tr.dataset.kind, id: tr.dataset.id }); });
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openResult({ kind: tr.dataset.kind, id: tr.dataset.id }); });
    });
  }

  function renderSaved() {
    const box = q('#gs-saved');
    box.innerHTML = searchState.saved.length
      ? `<span class="tb-label">Saved views:</span> ${searchState.saved.map((v, i) => `<button class="btn small" data-view="${i}">${esc(v.name)}</button> <button class="btn small ghost" data-delview="${i}" aria-label="Delete view ${esc(v.name)}">✕</button>`).join(' ')}`
      : '';
    box.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
      const v = searchState.saved[Number(b.dataset.view)];
      q('#gs-q').value = v.q; q('#gs-type').value = v.type; searchState.page = 1; runSearch();
    }));
    box.querySelectorAll('[data-delview]').forEach((b) => b.addEventListener('click', () => {
      searchState.saved.splice(Number(b.dataset.delview), 1); persistSavedViews(); renderSaved();
    }));
  }
  renderSaved();

  q('#gs-q').addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => { searchState.page = 1; runSearch(); }, 250); });
  q('#gs-type').addEventListener('change', () => { searchState.page = 1; runSearch(); });
  q('#gs-prev').addEventListener('click', () => { if (searchState.page > 1) { searchState.page--; runSearch(); } });
  q('#gs-next').addEventListener('click', () => { if (searchState.page < searchState.pages) { searchState.page++; runSearch(); } });
  q('#gs-save-view').addEventListener('click', () => {
    if (!searchState.q.trim()) { ctx.toast('Type a query first, then save the view.', 'err'); return; }
    openModal({
      title: 'Save search view', sub: 'Stored in this browser; applies the same query + type filter.',
      bodyHtml: `<div class="field"><label>View name</label><input name="name" required placeholder="e.g. Open NBFC leads"></div>`,
      submitLabel: 'Save view',
      onSubmit(data) {
        searchState.saved.push({ name: data.name.trim(), q: searchState.q, type: searchState.type });
        persistSavedViews(); renderSaved(); ctx.toast('View saved.');
      },
    });
  });

  async function bulk(patchFn, label) {
    if (!searchState.selected.size) { ctx.toast('Select at least one result first.', 'err'); return; }
    if (!ctx.serverMode) { ctx.toast('Bulk actions need the API server (npm start).', 'err'); return; }
    let done = 0;
    for (const key of searchState.selected) {
      const [kind, id] = key.split(/:(.*)/s).slice(0, 2);
      try { await ctx.api.patchEntity(kind, id, patchFn()); done++; } catch (e) { ctx.toast(e.message, 'err'); }
    }
    ctx.audit('search.bulk', `${label}: ${done} record(s)`);
    await ctx.reloadState();
    runSearch();
    ctx.toast(`${label} applied to ${done} record(s).`);
  }
  q('#gs-assign')?.addEventListener('click', () => {
    const ownerId = q('#gs-owner').value;
    if (!ownerId) { ctx.toast('Choose an owner first.', 'err'); return; }
    bulk(() => ({ ownerId }), 'Owner assigned');
  });
  q('#gs-addtag')?.addEventListener('click', () => {
    const tag = q('#gs-tag').value.trim();
    if (!tag) { ctx.toast('Type a tag first.', 'err'); return; }
    bulk(() => ({ tagsAdd: [tag] }), 'Tag added');
  });
  q('#gs-export').addEventListener('click', () => {
    const rows = searchState.results.map((r) => ({
      Kind: KIND_LABEL[r.kind] || r.kind, ID: r.id, Title: r.title, Detail: r.subtitle || '',
      Status: r.status || '', Owner: ctx.userName(r.ownerId) || '',
      Fields: r.kind === 'records' ? Object.entries(r.fields || {}).map(([k, v]) => `${k}=${v}`).join('; ') : '',
    }));
    if (!rows.length) { ctx.toast('Nothing to export — run a search first.', 'err'); return; }
    download(`ampl-search-results-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(['Kind', 'ID', 'Title', 'Detail', 'Status', 'Owner', 'Fields'], rows));
    ctx.audit('export', `Search results CSV (${rows.length} rows)`);
    ctx.persist();
    ctx.toast('CSV downloaded (restricted fields excluded).');
  });

  runSearch();
}

// ===========================================================================
// CONFIGURATION
// ===========================================================================
export function renderConfig(ctx, root) {
  const canAdmin = ctx.can('settings.edit');
  const schema = ctx.db.schema || {};
  const lists = schemaLists(ctx);
  const fields = schema.fields || [];
  const workflows = schema.workflows || [];
  const recordTypes = [...new Set([...(schema.recordTypes || []), ...((ctx.db.records || []).map((r) => r.type))])];

  root.innerHTML = `
    <div class="view-head"><div><h2>Configuration</h2>
      <p>Admin-only setup that needs no code changes: custom fields (incl. restricted/sensitive flags), vocabularies, record types, workflow templates, retention, backup &amp; restore. Changes apply immediately and are audit-logged.</p></div></div>
    ${!canAdmin ? lockNote('configuration requires the Admin role') : ''}
    <div class="grid-2">
      <div class="card"><h3>Custom fields</h3><p class="card-sub">Fields for generic records (and future entity extensions). <b>Restricted</b> fields are hidden from global search and exports.</p>
        ${fields.length ? `<div class="table-wrap"><table><thead><tr><th>Key</th><th>Label</th><th class="col-hide-sm">Type</th><th>Entity</th><th>Flags</th><th></th></tr></thead>
          <tbody>${fields.map((f, i) => `<tr class="no-click"><td class="mono">${esc(f.key)}</td><td>${esc(f.label)}</td><td class="col-hide-sm">${esc(f.type)}</td><td>${esc(f.entity)}</td>
          <td>${f.required ? '<span class="badge b-warn">required</span> ' : ''}${f.sensitive ? '<span class="badge b-bad">restricted</span>' : ''}</td>
          <td>${canAdmin ? `<button class="btn small danger" data-delfield="${i}">Delete</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
          : '<p class="muted small">No custom fields yet.</p>'}
        ${canAdmin ? `<form id="cfg-field" style="margin-top:14px"><div class="form-grid">
          <div class="field"><label>Label</label><input name="label" required placeholder="e.g. Credit segment"></div>
          <div class="field"><label>Key (auto from label)</label><input name="key" placeholder="credit_segment"></div>
          <div class="field"><label>Type</label><select name="type">${['text', 'number', 'date', 'select', 'boolean'].map((t) => `<option>${t}</option>`).join('')}</select></div>
          <div class="field"><label>Applies to</label><select name="entity">${['record', 'lead', 'client', 'task', 'ticket'].map((t) => `<option>${t}</option>`).join('')}</select></div>
          <div class="field"><label><input type="checkbox" name="required"> Required</label></div>
          <div class="field"><label><input type="checkbox" name="sensitive"> Restricted (hidden from search/exports)</label></div>
        </div><button class="btn primary small" type="submit">Add field</button></form>` : ''}
      </div>
      <div class="card"><h3>Record types</h3><p class="card-sub">Types available in the Import Centre and manual record creation.</p>
        <p>${recordTypes.length ? recordTypes.map((t) => `<span class="tag">${esc(t)}</span>`).join('') : '<span class="muted small">None yet — imports create types as needed.</span>'}</p>
        ${canAdmin ? `<form id="cfg-rectype" style="display:flex;gap:8px"><input name="name" required placeholder="New record type name" aria-label="New record type name"><button class="btn small primary" type="submit">Add type</button></form>` : ''}
        <h3 style="margin-top:22px">Workflow templates</h3>
        <p class="card-sub">Labelled templates an admin can adapt. The enforced lead pipeline remains the built-in transition map; templates document the intended stages/SLAs for each queue.</p>
        ${workflows.length ? `<ul class="mini-list">${workflows.map((w, i) => `<li><div class="grow"><b>${esc(w.name)}</b><div class="row-sub">${esc(w.entity)} · SLA ${esc(w.slaDays)}d · ${(w.stages || []).map(esc).join(' → ')}</div><div class="row-sub">${esc(w.note || '')}</div></div>${canAdmin ? `<button class="btn small danger" data-delwf="${i}">Delete</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">No templates yet.</p>'}
        ${canAdmin ? `<form id="cfg-wf" style="margin-top:12px"><div class="form-grid">
          <div class="field"><label>Name</label><input name="name" required placeholder="e.g. NBFC enquiry flow"></div>
          <div class="field"><label>Entity</label><select name="entity">${['leads', 'clients', 'tasks', 'tickets', 'records'].map((t) => `<option>${t}</option>`).join('')}</select></div>
          <div class="field"><label>SLA (days)</label><input name="slaDays" type="number" min="0" value="3"></div>
          <div class="field"><label>Stages (comma separated)</label><input name="stages" required placeholder="New, Contacted, Converted"></div>
        </div><button class="btn small primary" type="submit">Add template</button></form>` : ''}
      </div>
    </div>
    <div class="grid-2">
      <div class="card"><h3>Vocabularies</h3><p class="card-sub">One value per line. Lead stages: built-in stages keep the enforced transition map; custom stages move freely. Empty list restores defaults.</p>
        ${canAdmin ? `<form id="cfg-vocab">
          <div class="field"><label>Lead stages</label><textarea name="leadStages">${esc(lists.stages.join('\n'))}</textarea></div>
          <div class="field"><label>Ticket categories</label><textarea name="ticketCategories">${esc(lists.ticketCategories.join('\n'))}</textarea></div>
          <div class="field"><label>Segments</label><textarea name="segments">${esc(lists.segments.join('\n'))}</textarea></div>
          <button class="btn primary small" type="submit">Save vocabularies</button></form>` : '<p class="muted small">Admin role required to edit.</p>'}
      </div>
      <div class="card"><h3>Data governance, backup &amp; restore</h3>
        <p class="card-sub">Raw uploads are stored server-side with retention; purging removes files past retention but keeps batch metadata/provenance.</p>
        ${canAdmin ? `<form id="cfg-retention" style="display:flex;gap:8px;align-items:end;margin-bottom:12px">
          <div class="field" style="margin:0"><label>Raw-file retention (days)</label><input name="retentionDays" type="number" min="1" value="${esc(schema.retentionDays ?? 365)}"></div>
          <button class="btn small" type="submit">Save</button></form>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn small" id="cfg-purge">Purge expired uploads</button>
          <button class="btn small" id="cfg-backup">⬇ Backup (JSON)</button>
          <label class="btn small" for="cfg-restore-file" style="cursor:pointer">Restore from backup…</label>
          <input type="file" id="cfg-restore-file" accept=".json,application/json" class="hidden" aria-label="Restore backup JSON file">
        </div>
        <p class="small muted" style="margin-top:12px">Restore replaces the entire server store (current audit included in the backup). Confirm carefully — this is the local-dev disaster-recovery path; production uses scheduled database backups with tested restores.</p>`
        : '<p class="muted small">Admin role required.</p>'}
      </div>
    </div>`;

  const saveSchema = async (patch, label) => {
    try {
      const next = { ...(ctx.db.schema || {}), ...patch };
      await ctx.api.putSchema(next);
      ctx.audit('config.update', label);
      await ctx.reloadState();
      ctx.toast('Configuration saved.');
    } catch (e) { ctx.toast(e.message, 'err'); }
  };

  root.querySelector('#cfg-field')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target).entries());
    const key = (data.key || data.label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!key) { ctx.toast('Field needs a label or key.', 'err'); return; }
    if ((schema.fields || []).some((f) => f.key === key)) { ctx.toast(`Field key “${key}” already exists.`, 'err'); return; }
    saveSchema({ fields: [...(schema.fields || []), { key, label: data.label, type: data.type, entity: data.entity, required: Boolean(data.required), sensitive: Boolean(data.sensitive) }] }, `Custom field ${key} added`);
  });
  root.querySelectorAll('[data-delfield]').forEach((b) => b.addEventListener('click', () => {
    const next = (schema.fields || []).filter((_, i) => i !== Number(b.dataset.delfield));
    saveSchema({ fields: next }, 'Custom field deleted');
  }));
  root.querySelector('#cfg-rectype')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = Object.fromEntries(new FormData(e.target).entries()).name.trim();
    if (!name) return;
    saveSchema({ recordTypes: [...new Set([...(schema.recordTypes || []), name])] }, `Record type ${name} added`);
  });
  root.querySelector('#cfg-wf')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target).entries());
    const wf = {
      id: `WF-${Date.now() % 100000}`, name: data.name.trim(), entity: data.entity,
      slaDays: Number(data.slaDays || 0), stages: String(data.stages).split(',').map((s) => s.trim()).filter(Boolean),
      note: 'Admin-configured template.',
    };
    saveSchema({ workflows: [...(schema.workflows || []), wf] }, `Workflow template ${wf.name} added`);
  });
  root.querySelectorAll('[data-delwf]').forEach((b) => b.addEventListener('click', () => {
    saveSchema({ workflows: (schema.workflows || []).filter((_, i) => i !== Number(b.dataset.delwf)) }, 'Workflow template deleted');
  }));
  root.querySelector('#cfg-vocab')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.target).entries());
    const lines = (v) => String(v || '').split('\n').map((s) => s.trim()).filter(Boolean);
    saveSchema({
      leadStages: lines(data.leadStages).length ? lines(data.leadStages) : null,
      ticketCategories: lines(data.ticketCategories).length ? lines(data.ticketCategories) : null,
      segments: lines(data.segments).length ? lines(data.segments) : null,
    }, 'Vocabularies updated');
  });
  root.querySelector('#cfg-retention')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const days = Number(Object.fromEntries(new FormData(e.target).entries()).retentionDays);
    saveSchema({ retentionDays: Math.min(3650, Math.max(1, days || 365)) }, `Raw-file retention set to ${days}d`);
  });
  root.querySelector('#cfg-purge')?.addEventListener('click', async () => {
    try {
      const res = await ctx.api.purgeUploads();
      ctx.audit('uploads.purge', `${res.purged} expired upload(s) purged`);
      ctx.persist();
      ctx.toast(`${res.purged} expired upload(s) purged (metadata retained).`);
    } catch (err) { ctx.toast(err.message, 'err'); }
  });
  root.querySelector('#cfg-backup')?.addEventListener('click', async () => {
    try {
      const env = await ctx.api.backup();
      download(`ampl-dashboard-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(env, null, 2), 'application/json');
      ctx.toast('Backup downloaded.');
    } catch (err) { ctx.toast(err.message, 'err'); }
  });
  root.querySelector('#cfg-restore-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    let envelope;
    try { envelope = JSON.parse(await file.text()); } catch { ctx.toast('Restore file is not valid JSON.', 'err'); return; }
    openModal({
      title: 'Restore this backup?',
      sub: 'The entire server store is replaced with the backup contents. Current data beyond the backup will be lost.',
      bodyHtml: '<p class="muted">Take a fresh backup first if you are unsure.</p>',
      submitLabel: 'Restore backup',
      onSubmit: async () => {
        try {
          await ctx.api.restore(envelope);
          await ctx.reloadState();
          ctx.toast('Backup restored.');
        } catch (err) { ctx.toast(err.message, 'err'); return false; }
      },
    });
  });
}
