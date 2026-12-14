// App shell: routing, sidebar, global search, role switching, ctx wiring.
import { loadDb, putState, resetRemote, loadSession, saveSession, audit, setActor, apiClient, isServerMode } from './store.js';
import { can as canRole, computeOverview, onboardingProgress } from './logic.js';
import { esc, toast, closeDrawer, icon } from './ui.js';
import { initAnnaPanel } from './anna.js';
import {
  renderOverview, renderLeads, renderClients, renderTasks, renderServices,
  renderOnboarding, renderSupport, renderReports, renderTeam, renderSettings,
  renderImport, renderSearch, renderConfig,
  openLeadDrawer, openClientDrawer, openTaskDrawer, openTicketDrawer, openRecordDrawer,
} from './views.js';

const ROUTES = [
  { id: 'overview', label: 'Overview', icon: icon('grid'), section: 'Run the business', render: renderOverview },
  { id: 'leads', label: 'Leads & Enquiries', icon: icon('funnel'), section: 'Run the business', render: renderLeads },
  { id: 'clients', label: 'Clients', icon: icon('users'), section: 'Run the business', render: renderClients },
  { id: 'tasks', label: 'Follow-ups', icon: icon('checkSquare'), section: 'Run the business', render: renderTasks },
  { id: 'onboarding', label: 'Onboarding', icon: icon('compass'), section: 'Run the business', render: renderOnboarding },
  { id: 'services', label: 'Services', icon: icon('layers'), section: 'Offerings', render: renderServices },
  { id: 'support', label: 'Support', icon: icon('mail'), section: 'Offerings', render: renderSupport },
  { id: 'reports', label: 'Reports & Exports', icon: icon('chart'), section: 'Insights & control', render: renderReports },
  { id: 'team', label: 'Team & Access', icon: icon('shield'), section: 'Insights & control', render: renderTeam },
  { id: 'search', label: 'Global Search', icon: icon('search'), section: 'Data & system', render: renderSearch },
  { id: 'import', label: 'Import Centre', icon: icon('download'), section: 'Data & system', render: renderImport },
  { id: 'config', label: 'Configuration', icon: icon('sliders'), section: 'Data & system', render: renderConfig },
  { id: 'settings', label: 'Settings & Audit', icon: icon('gear'), section: 'Data & system', render: renderSettings },
];

let db = null;
let currentUserId = loadSession();
let currentRoute = 'overview';

const me = () => db.users.find((u) => u.id === currentUserId) || db.users[0];
const userName = (id) => db.users.find((u) => u.id === id)?.name.replace(' (Demo)', '') || '';
const initials = (id) => db.users.find((u) => u.id === id)?.initials || '?';

const ctx = {
  get db() { return db; },
  get me() { return me(); },
  can: (action) => canRole(me().role, action),
  userName, initials,
  persist: () => {
    putState(db).then((res) => {
      if (res.conflict) {
        toast('This data changed elsewhere since you loaded it. Reloading the latest version — please redo the last change.', 'err');
        ctx.reloadState();
      } else if (!res.ok && !ctx._persistWarned) {
        ctx._persistWarned = true;
        toast('Warning: changes could not be saved (server/storage unavailable). Work shown here may be lost on reload.', 'err');
      }
    }).catch(() => {});
  },
  audit: (action, detail) => audit(db, me().id, action, detail),
  toast: (msg, kind) => toast(msg, kind),
  go: (route) => { location.hash = `#/${route}`; },
  refresh: () => renderCurrent(false),
  reloadState: async () => {
    db = await loadDb();
    if (!db.users.find((u) => u.id === currentUserId)) currentUserId = db.users[0]?.id || 'U-1';
    setActor(currentUserId);
    buildNav(); renderCurrent(false);
  },
  resetAll: async () => { db = await resetRemote(); buildNav(); renderCurrent(false); },
  api: apiClient,
  get serverMode() { return isServerMode(); },
};

function counts() {
  const m = computeOverview(db);
  return {
    leads: m.activeLeads + m.byStage.Converted + m.byStage.Lost ? m.newLeads : 0,
    tasks: m.overdueTasks, support: m.overdueTickets, onboarding: m.onboardingInProgress,
  };
}

function routeBadge(routeId) {
  const c = counts();
  if (routeId === 'leads' && c.leads) return `<span class="count">${c.leads} new</span>`;
  if (routeId === 'tasks' && c.tasks) return `<span class="count warn">${c.tasks} overdue</span>`;
  if (routeId === 'support' && c.support) return `<span class="count warn">${c.support} due</span>`;
  if (routeId === 'onboarding' && c.onboarding) return `<span class="count">${c.onboarding}</span>`;
  return '';
}

function buildNav() {
  const nav = document.querySelector('#nav');
  let lastSection = '';
  nav.innerHTML = ROUTES.map((r) => {
    const head = r.section !== lastSection ? `<div class="nav-label">${esc(r.section)}</div>` : '';
    lastSection = r.section;
    return `${head}<a href="#/${r.id}" data-route="${r.id}" class="${r.id === currentRoute ? 'active' : ''}" aria-current="${r.id === currentRoute ? 'page' : 'false'}"><span class="ico" aria-hidden="true">${r.icon}</span>${esc(r.label)}${routeBadge(r.id)}</a>`;
  }).join('');
}

function renderCurrent(pushHash = true, animate = false) {
  const route = ROUTES.find((r) => r.id === currentRoute) || ROUTES[0];
  document.querySelector('#page-title').textContent = route.label;
  document.querySelector('#crumbs').textContent = `AMPL Capital · ${route.section}`;
  buildNav();
  const root = document.querySelector('#view');
  root.innerHTML = '';
  route.render(ctx, root);
  // Enter motion plays on navigation only (see syncFromHash), never on
  // in-place refreshes such as filtering or saving.
  if (animate) {
    root.classList.remove('view-enter');
    void root.offsetWidth; // restart the CSS animation cleanly
    root.classList.add('view-enter');
    // Remove the class once the enter animation has played (max delay .14s
    // + .3s duration), otherwise freshly rendered children (e.g. while
    // typing in a filter) would replay it.
    clearTimeout(renderCurrent._enterTimer);
    renderCurrent._enterTimer = setTimeout(() => root.classList.remove('view-enter'), 500);
  }
  document.querySelector('.sidebar')?.classList.remove('open');
  syncBodyLock();
}

function syncFromHash() {
  const id = (location.hash.replace('#/', '') || 'overview').split('?')[0];
  currentRoute = ROUTES.some((r) => r.id === id) ? id : 'overview';
  closeDrawer();
  renderCurrent(false, true);
  window.scrollTo({ top: 0 });
}

// --- Header: user/role switcher (custom dropdown; same behaviour as the
// former native select — switches actor, audits, re-renders, toasts) ---
function renderUserChip() {
  const u = me();
  const chip = document.querySelector('#user-chip');
  const avatarCls = u.role === 'Admin' ? '' : u.role === 'Viewer' ? 'slate' : 'navy';
  chip.innerHTML = `
    <div class="role-menu-wrap" id="role-wrap" data-open="false">
      <button type="button" class="role-chip" id="role-chip" aria-haspopup="listbox" aria-expanded="false" aria-label="Act as ${esc(u.name.replace(' (Demo)', ''))}, ${esc(u.role)}. Change acting user">
        <span class="avatar ${avatarCls}">${esc(u.initials)}</span>
        <span class="user-meta"><b>${esc(u.name.replace(' (Demo)', ''))}</b><span>${esc(u.title)} · ${esc(u.role)}</span></span>
        <span class="chev" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
      </button>
      <div class="role-menu hidden" id="role-menu" role="listbox" aria-label="Act as user">
        <div class="role-menu-label">Act as (demo role switcher)</div>
        ${db.users.map((x) => `
          <button type="button" class="role-opt" role="option" data-user="${x.id}" aria-selected="${x.id === u.id}">
            <span class="avatar ${x.role === 'Admin' ? '' : x.role === 'Viewer' ? 'slate' : 'navy'}">${esc(x.initials)}</span>
            <span><span class="role-opt-name">${esc(x.name.replace(' (Demo)', ''))}</span><span class="role-opt-role">${esc(x.title)} · ${esc(x.role)}</span></span>
            ${x.id === u.id ? `<span class="role-check" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 12.5 5 5L19.5 7"/></svg></span>` : ''}
          </button>`).join('')}
      </div>
    </div>`;
  wireRoleMenu();
}

function selectActingUser(userId) {
  currentUserId = userId;
  saveSession(currentUserId);
  setActor(currentUserId);
  audit(db, currentUserId, 'session.role', `Now acting as ${me().name.replace(' (Demo)', '')} (${me().role})`);
  ctx.persist();
  renderUserChip(); renderCurrent(false);
  toast(`Now viewing as ${me().role}. ${me().role === 'Viewer' ? 'Editing controls are disabled.' : 'Editing controls enabled.'}`);
}

function wireRoleMenu() {
  const wrap = document.querySelector('#role-wrap');
  const btn = document.querySelector('#role-chip');
  const menu = document.querySelector('#role-menu');
  if (!wrap || !btn || !menu) return;
  const options = () => [...menu.querySelectorAll('.role-opt')];
  const setOpen = (open) => {
    wrap.dataset.open = String(open);
    btn.setAttribute('aria-expanded', String(open));
    menu.classList.toggle('hidden', !open);
    if (open) {
      const current = menu.querySelector('[aria-selected="true"]') || menu.querySelector('.role-opt');
      current?.focus();
    }
  };
  btn.addEventListener('click', () => setOpen(wrap.dataset.open !== 'true'));
  menu.addEventListener('click', (e) => {
    const opt = e.target.closest('.role-opt');
    if (!opt) return;
    setOpen(false);
    selectActingUser(opt.dataset.user);
  });
  menu.addEventListener('keydown', (e) => {
    const opts = options();
    const idx = opts.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (opts[idx + 1] || opts[0])?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (opts[idx - 1] || opts[opts.length - 1])?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); btn.focus(); }
    else if (e.key === 'Enter' || e.key === ' ') {
      const opt = opts[idx];
      if (opt) { e.preventDefault(); setOpen(false); selectActingUser(opt.dataset.user); }
    }
  });
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (wrap.dataset.open === 'true' && !wrap.contains(e.target)) setOpen(false);
  });
}

// --- Global search across leads, clients, tasks, tickets, records ---
function globalSearch(q) {
  const s = q.trim().toLowerCase();
  if (s.length < 2) return [];
  const out = [];
  for (const l of db.leads) if (`${l.name} ${l.id} ${l.city}`.toLowerCase().includes(s)) out.push({ kind: 'Lead', label: l.name, sub: `${l.id} · ${l.stage}`, open: () => openLeadDrawer(ctx, l.id) });
  for (const c of db.clients) if (`${c.name} ${c.id} ${c.city}`.toLowerCase().includes(s)) out.push({ kind: 'Client', label: c.name, sub: `${c.id} · ${onboardingProgress(c.onboarding)}% onboarded`, open: () => openClientDrawer(ctx, c.id) });
  for (const t of db.tasks) if (`${t.title} ${t.id}`.toLowerCase().includes(s)) out.push({ kind: 'Task', label: t.title, sub: `${t.id} · ${t.status}`, open: () => openTaskDrawer(ctx, t.id) });
  for (const t of db.tickets) if (`${t.subject} ${t.id}`.toLowerCase().includes(s)) out.push({ kind: 'Support', label: t.subject, sub: `${t.id} · ${t.status}`, open: () => openTicketDrawer(ctx, t.id) });
  for (const r of db.records || []) {
    const hay = [r.title, r.type, r.id, ...Object.values(r.fields || {}), ...(r.tags || [])].join(' ').toLowerCase();
    if (hay.includes(s)) out.push({ kind: 'Record', label: r.title, sub: `${r.id} · ${r.type}`, open: () => openRecordDrawer(ctx, r.id) });
  }
  return out.slice(0, 8);
}

function wireSearch() {
  const input = document.querySelector('#global-search');
  const box = document.querySelector('#search-results');
  const render = () => {
    const results = globalSearch(input.value);
    if (!input.value.trim()) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.innerHTML = results.length
      ? results.map((r, i) => `<button data-idx="${i}"><span class="kind">${esc(r.kind)}</span><span><b>${esc(r.label)}</b><br><span class="small muted">${esc(r.sub)}</span></span></button>`).join('')
      : `<div style="padding:14px" class="muted small">No matches for “${esc(input.value)}”.</div>`;
    box.classList.remove('hidden');
    box.querySelectorAll('[data-idx]').forEach((b) => b.addEventListener('click', () => { results[Number(b.dataset.idx)].open(); box.classList.add('hidden'); }));
  };
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { box.classList.add('hidden'); }});
  document.addEventListener('click', (e) => { if (!e.target.closest('.searchbox')) box.classList.add('hidden'); });
}

// Click ripple on buttons (SEAI liquid-metal button micro-interaction):
// a radial pulse at the pointer position, removed after the animation.
// Skipped entirely under prefers-reduced-motion.
function wireRipples() {
  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.btn');
    if (!btn || btn.disabled || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = btn.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'btn-ripple';
    ripple.style.left = `${e.clientX - rect.left}px`;
    ripple.style.top = `${e.clientY - rect.top}px`;
    btn.appendChild(ripple);
    setTimeout(() => ripple.remove(), 650);
  });
}

// --- Mobile drawer: backdrop, body scroll-lock, focus restore ---
// Fixed-body lock (not just overflow:hidden, which programmatic scroll can
// still bypass): the body is pinned at the current scroll offset while the
// drawer is open and the exact prior scroll position is restored on close.
let lockScrollY = null;
function syncBodyLock() {
  // Locked while the mobile drawer is open OR the (modal) Anna panel is open
  // at any width. Anna announces changes via the 'anna:changed' event.
  const drawerOpen = document.querySelector('.sidebar')?.classList.contains('open');
  const annaOpen = document.querySelector('#anna-panel')?.classList.contains('open');
  const modalOpen = !!document.querySelector('.modal-wrap');
  const mobile = window.matchMedia('(max-width: 900px)').matches;
  // Anna locks scroll only in its mobile modal presentation (≤700px);
  // on desktop it is a non-modal popup and the page stays usable.
  // Modals lock at every width (true modal semantics).
  const annaMobile = annaOpen && window.matchMedia('(max-width: 700px)').matches;
  const open = modalOpen || annaMobile || (drawerOpen && mobile);
  if (open) {
    if (lockScrollY === null) {
      lockScrollY = window.scrollY;
      const b = document.body.style;
      b.position = 'fixed';
      b.top = `-${lockScrollY}px`;
      b.left = '0'; b.right = '0'; b.width = '100%';
      b.overflow = 'hidden';
    }
  } else if (lockScrollY !== null) {
    const b = document.body.style;
    const y = lockScrollY;
    b.position = ''; b.top = ''; b.left = ''; b.right = ''; b.width = ''; b.overflow = '';
    lockScrollY = null;
    window.scrollTo(0, y);
  }
}
function closeSidebar(refocus = false) {
  const sb = document.querySelector('.sidebar');
  if (!sb?.classList.contains('open')) return;
  sb.classList.remove('open');
  syncBodyLock();
  if (refocus) document.querySelector('#menu-btn')?.focus();
}

async function init() {
  db = await loadDb();
  if (!db.users?.find((u) => u.id === currentUserId)) currentUserId = db.users?.[0]?.id || 'U-1';
  setActor(currentUserId);
  renderUserChip();
  wireSearch();
  wireRipples();
  initAnnaPanel(ctx);
  window.addEventListener('hashchange', syncFromHash);
  document.querySelector('#menu-btn')?.addEventListener('click', () => {
    const sb = document.querySelector('.sidebar');
    const willOpen = !sb?.classList.contains('open');
    sb?.classList.toggle('open');
    syncBodyLock();
    // Mutual exclusivity: opening the drawer closes Ask Anna (the toggle is
    // also CSS-hidden while the drawer is open — belt and braces).
    if (willOpen) window.dispatchEvent(new CustomEvent('anna:close'));
  });
  // Backdrop: tap/click anywhere outside the drawer closes it.
  document.querySelector('#sidebar-scrim')?.addEventListener('click', () => closeSidebar(true));
  // Anna panel closes the drawer directly (mutual exclusion) — relock sync.
  window.addEventListener('sidebar:changed', syncBodyLock);
  window.addEventListener('anna:changed', syncBodyLock);
  window.addEventListener('modal:changed', syncBodyLock);
  // Crossing the breakpoint (rotate/resize to desktop) releases the lock.
  window.matchMedia('(max-width: 900px)').addEventListener?.('change', syncBodyLock);
  window.matchMedia('(max-width: 700px)').addEventListener?.('change', syncBodyLock);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeDrawer(); closeSidebar(true); }
  });
  if (!location.hash) history.replaceState(null, '', '#/overview');
  syncFromHash();
}

init();
