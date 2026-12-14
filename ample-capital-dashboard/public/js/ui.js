// Small UI helpers shared by all views. Views build HTML strings and then
// wire events; every user-supplied string passes through esc().

// Consistent inline SVG icon set (24-grid, 1.7px stroke, round caps).
// Replaces all emoji/glyph navigation icons.
const ICON_PATHS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  funnel: '<path d="M4 4h16l-6.2 7.2V19l-3.6 2v-9.8L4 4z"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.6 19.5c.8-3 2.9-4.5 5.4-4.5s4.6 1.5 5.4 4.5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.6 14.6c2 .3 3.4 1.7 3.9 4.4"/>',
  checkSquare: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="m8 12.5 2.6 2.6L16 9.5"/>',
  compass: '<circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  layers: '<path d="m12 3 9 4.7-9 4.7-9-4.7L12 3z"/><path d="m3.5 12.5 8.5 4.4 8.5-4.4"/><path d="m3.5 16.8 8.5 4.4 8.5-4.4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
  chart: '<path d="M5 20v-9M12 20V4M19 20v-6"/><path d="M3.5 20h17"/>',
  shield: '<path d="M12 3l7 2.8V11c0 4.8-3.4 8.2-7 10-3.6-1.8-7-5.2-7-10V5.8L12 3z"/><path d="m9 11.5 2.2 2.2L15.5 9.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6"/>',
  download: '<path d="M12 4v11m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  sliders: '<path d="M4 7h8M16 7h4M4 12h3M9 12h11M4 17h10M18 17h2"/><circle cx="14" cy="7" r="2"/><circle cx="7" cy="12" r="2"/><circle cx="16" cy="17" r="2"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4 11 13"/><path d="M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  alert: '<path d="M12 3.5 2.8 20h18.4L12 3.5z"/><path d="M12 10v4.5M12 17.4v.1"/>',
};
export function icon(name, size = 16) {
  const paths = ICON_PATHS[name] || ICON_PATHS.grid;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}
export const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Badge colour per pipeline stage / status — kept in one place.
export function stageBadge(stage) {
  const map = {
    'New Enquiry': 'b-plum', 'Contacted': 'b-info', 'Discovery Meeting': 'b-navy',
    'Plan Shared': 'b-peach', 'Onboarding': 'b-warn', 'Converted': 'b-ok',
    'On Hold': 'b-muted', 'Lost': 'b-bad',
    'Open': 'b-plum', 'In Progress': 'b-info', 'Done': 'b-ok', 'Cancelled': 'b-muted',
    'Waiting on Client': 'b-warn', 'Resolved': 'b-ok', 'Closed': 'b-muted',
    'Active': 'b-ok', 'Archived': 'b-muted',
    'Discovery': 'b-info', 'Plan in progress': 'b-warn', 'Under review': 'b-navy', 'Recorded externally': 'b-muted',
    'High': 'b-bad', 'Normal': 'b-muted', 'Low': 'b-info',
    'Recorded': 'b-ok', 'Not recorded': 'b-warn',
  };
  return `<span class="badge ${map[stage] || 'b-muted'}">${esc(stage)}</span>`;
}

export function emptyState(title, body, actionHtml = '') {
  return `<div class="empty"><b>${esc(title)}</b>${esc(body)}${actionHtml}</div>`;
}

export function toast(msg, kind = '') {
  const stack = $('#toasts') || document.body;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', 'status');
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

// Background inert while a modal is open (app shell, Anna toggle/panel).
function setBackgroundInert(on) {
  if (!('inert' in HTMLElement.prototype)) return;
  for (const sel of ['.app', '#anna-toggle', '#anna-panel']) {
    const el = document.querySelector(sel);
    if (el) el.inert = on;
  }
}

// Modal: openModal({title, sub, bodyHtml, onSubmit(formData)->true to close})
// Shared shell for every dialog in the product: opaque panel ABOVE the
// translucent backdrop, pinned header/footer, one internal scroll region
// (.modal-body), inert background, scroll lock via app sync, focus restored
// to the opener on close. Mobile becomes a bottom sheet (see styles.css).
export function openModal({ title, sub = '', bodyHtml, onSubmit, submitLabel = 'Save' }) {
  closeModal();
  const opener = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.id = 'modal-wrap';
  wrap.innerHTML = `
    <div class="scrim open" data-close></div>
    <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        ${sub ? `<p class="m-sub">${esc(sub)}</p>` : ''}
      </div>
      <form id="modal-form" class="modal-form" novalidate>
        <div class="modal-body">${bodyHtml}</div>
        <div class="modal-actions">
          <button type="button" class="btn" data-close>Cancel</button>
          <button type="submit" class="btn primary">${esc(submitLabel)}</button>
        </div>
      </form>
    </div>`;
  document.body.appendChild(wrap);
  wrap._opener = opener;
  setBackgroundInert(true);
  window.dispatchEvent(new CustomEvent('modal:changed'));
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key !== 'Tab') return;
    const focusables = [...wrap.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  const form = $('#modal-form');
  const first = form.querySelector('input,select,textarea');
  if (first) first.focus();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    if (onSubmit(data, form) !== false) closeModal();
  });
  return form;
}

export function closeModal() {
  const wrap = $('#modal-wrap');
  if (!wrap) return;
  const opener = wrap._opener;
  wrap.remove();
  setBackgroundInert(false);
  window.dispatchEvent(new CustomEvent('modal:changed'));
  if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus();
}

// Field helpers that render server-style validation errors under inputs.
export function fieldError(form, name, msg) {
  const input = form.querySelector(`[name="${name}"]`);
  if (!input) return;
  const wrap = input.closest('.field');
  wrap?.classList.add('invalid');
  let err = wrap?.querySelector('.err');
  if (!err && wrap) { err = document.createElement('span'); err.className = 'err'; wrap.appendChild(err); }
  if (err) err.textContent = msg || '';
  input.setAttribute('aria-invalid', msg ? 'true' : 'false');
}

export function showErrors(form, errors) {
  for (const [name, msg] of Object.entries(errors)) fieldError(form, name, msg);
}

// Drawer for entity detail panels.
export function openDrawer(html) {
  closeDrawer();
  const scrim = document.createElement('div');
  scrim.className = 'scrim open'; scrim.id = 'drawer-scrim';
  const drawer = document.createElement('aside');
  drawer.className = 'drawer'; drawer.id = 'drawer';
  drawer.setAttribute('role', 'dialog'); drawer.setAttribute('aria-modal', 'true');
  drawer.innerHTML = html;
  document.body.append(scrim, drawer);
  requestAnimationFrame(() => drawer.classList.add('open'));
  scrim.addEventListener('click', closeDrawer);
  drawer.addEventListener('click', (e) => { if (e.target.closest('[data-drawer-close]')) closeDrawer(); });
  drawer.querySelector('[data-drawer-close], .btn.primary, button')?.focus();
}
export function closeDrawer() {
  $('#drawer')?.remove(); $('#drawer-scrim')?.remove();
}

// Download a generated file (CSV/JSON exports in Reports & Settings).
export function download(filename, content, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
