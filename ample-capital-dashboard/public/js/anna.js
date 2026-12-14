// Ask Anna — text assistant panel against the shared AMPL OS brain
// (server/assistant.js via POST /api/assistant/chat; the same brain also
// serves the standalone anna-voice-agent through /api/assistant/prompt).
//
// Presentation is width-dependent:
//   Desktop (>700px): compact anchored popup. The dashboard remains fully
//     usable behind it — no scrim, no scroll lock, no inert background.
//   Mobile (≤700px): true full-screen modal sheet — scrim, inert
//     background, body scroll locked, focus contained in the panel.
// Text chat only: no audio controls, recognition, or playback exist in
// this experience. Conversation lives in the page session only; executed
// actions are audit-logged server-side. Writes require confirmation.
import { esc } from './ui.js';

const $ = (s) => document.querySelector(s);
const mobileMq = window.matchMedia('(max-width: 700px)');

export function initAnnaPanel(ctx) {
  const toggle = $('#anna-toggle');
  const panel = $('#anna-panel');
  if (!toggle || !panel) return;
  const messagesEl = $('#anna-messages');
  const input = $('#anna-input');
  const form = $('#anna-form');
  const statusEl = $('#anna-status');
  const modeEl = $('#anna-mode');
  const appRoot = document.querySelector('.app');

  let open = false;
  let greeted = false;
  let lastUserText = '';

  const setStatus = (msg) => { statusEl.textContent = msg || ''; };
  const setMode = (mode) => {
    if (!modeEl) return;
    modeEl.textContent = mode === 'llm' ? 'Live reasoning enabled' : 'Demo mode';
  };
  const isModal = () => open && mobileMq.matches;

  function applyModalMode() {
    // Inert background only in modal (mobile full-screen) presentation.
    if ('inert' in HTMLElement.prototype) {
      const modal = isModal();
      if (appRoot) appRoot.inert = modal;
      toggle.inert = modal;
    }
  }

  function bubble(who, text, extraHtml = '') {
    const div = document.createElement('div');
    div.className = `anna-bubble ${who}`;
    div.innerHTML = `<div>${esc(text)}</div>${extraHtml}`;
    messagesEl.appendChild(div);
    panel.scrollTop = panel.scrollHeight;
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return div;
  }

  async function send(text, payload = {}) {
    lastUserText = text;
    bubble('user', text);
    const thinking = bubble('anna', 'Reviewing…');
    thinking.classList.add('thinking');
    setStatus('Processing request.');
    try {
      const res = await ctx.api.chat({ message: text, ...payload });
      thinking.remove();
      setMode(res.mode);
      let extra = '';
      if (res.pendingAction) {
        extra = `<div class="anna-confirm-row">
          <button class="btn small primary" data-confirm>Confirm</button>
          <button class="btn small ghost" data-cancel>Dismiss</button></div>`;
      }
      const b = bubble('anna', res.reply, extra);
      if (res.pendingAction) {
        b.querySelector('[data-confirm]')?.addEventListener('click', async () => {
          b.querySelector('.anna-confirm-row')?.remove();
          bubble('user', 'Confirmed.');
          const t2 = bubble('anna', 'Reviewing…'); t2.classList.add('thinking');
          try {
            const r2 = await ctx.api.chat({ confirm: true, action: res.pendingAction });
            t2.remove();
            bubble('anna', r2.reply);
            if (r2.executed) ctx.reloadState();
          } catch (e) {
            t2.remove();
            bubble('anna', `The action could not be completed: ${e.message}`);
          }
        });
        b.querySelector('[data-cancel]')?.addEventListener('click', () => {
          b.querySelector('.anna-confirm-row')?.remove();
          bubble('anna', 'Dismissed. No action was taken.');
        });
      }
      setStatus('');
    } catch (e) {
      thinking.remove();
      const b = bubble('anna', `The assistant service is unavailable (${e.message}).`, `<div class="anna-confirm-row"><button class="btn small" data-retry>Retry</button></div>`);
      b.querySelector('[data-retry]')?.addEventListener('click', () => send(lastUserText));
      setStatus('Connection unavailable. Please confirm the server is running, then retry.');
    }
  }

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    send(text);
  });

  function setOpen(next) {
    open = next;
    // Class-driven transitions (see styles.css): opening animates in;
    // closing stays mounted through its fade/slide-out (visibility flips
    // after the transition), so rapid toggles reverse smoothly with no
    // display:none snap or flicker, and pointer events end with the close.
    panel.classList.toggle('open', open);
    panel.setAttribute('aria-hidden', String(!open));
    toggle.setAttribute('aria-expanded', String(open));
    // Mutual exclusivity with the mobile sidebar drawer: opening Anna
    // closes the drawer. The app owns the body scroll-lock, so notify it.
    if (open && document.querySelector('.sidebar.open')) {
      document.querySelector('.sidebar.open')?.classList.remove('open');
      window.dispatchEvent(new CustomEvent('sidebar:changed'));
    }
    applyModalMode();
    window.dispatchEvent(new CustomEvent('anna:changed'));
    if (open) {
      if (!greeted) {
        greeted = true;
        bubble('anna', 'I’m Anna, assistant to AMPL Capital operations. I can retrieve records, review pipeline activity, and identify outstanding follow-ups. Proposed actions are confirmed with you before any change is made.');
      }
      input.focus();
    } else {
      toggle.focus();
    }
  }
  window.addEventListener('anna:close', () => { if (open) setOpen(false); });
  toggle.addEventListener('click', () => setOpen(!open));
  // Explicit close control in the panel header. (Regression: this binding
  // was dropped in the text-only rewrite — on mobile full-screen the ✕ is
  // the only visible close affordance, so its absence trapped the user.)
  $('#anna-close')?.addEventListener('click', () => setOpen(false));
  // Backdrop (mobile modal only): tap/click outside the panel closes Anna.
  $('#anna-scrim')?.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) setOpen(false);
  });
  // Focus containment applies only in modal (mobile) presentation.
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !isModal()) return;
    const focusables = [...panel.querySelectorAll('button:not([disabled]), input:not([disabled])')]
      .filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // Crossing the mobile breakpoint while open toggles modal behaviour.
  mobileMq.addEventListener?.('change', () => {
    applyModalMode();
    window.dispatchEvent(new CustomEvent('anna:changed'));
  });

  // Initial mode probe (best-effort).
  ctx.api.health().then(() => setMode('demo')).catch(() => setMode('demo'));
}
