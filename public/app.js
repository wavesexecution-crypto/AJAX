"use strict";

/*
 * The three pure-logic modules below (progress.js, notifications.js,
 * task-form.js) are inlined verbatim rather than imported: the server's
 * static allowlist only serves /, /app.js and /styles.css, and a
 * long-running instance reads these files from disk per request — so the
 * dashboard must work on an already-running server without a restart.
 * test/dashboard.test.js asserts this copy matches public/*.js exactly;
 * edit the modules there first, then re-inline. Do not edit one copy only.
 */

/* ===== inlined from public/progress.js (verbatim; see note above) ===== */
"use strict";

/**
 * Transparent ETA/progress estimation for the AJAX command dashboard.
 *
 * AJAX has no percent-complete signal from OpenCode, so this module never
 * invents one. Estimates are derived only from tasks that actually
 * succeeded on this server:
 *
 *   sample  = startedAt -> finishedAt of succeeded tasks
 *   total   = median(sample)
 *   range   = 25th-75th percentile (samples >= 3)
 *             widened to [total/2, total*2] when only 1-2 samples exist
 *             (labelled low confidence — the range is the honest answer)
 *   no samples -> "estimating": progress is indeterminate, no ETA shown.
 *
 * While a task is running, progress is elapsed/total, capped at 95% so the
 * bar never claims completion early; if elapsed passes the high end of the
 * range the task is flagged as running longer than its estimate.
 */

function parseMs(value) {
  const n = typeof value === "number" ? value : Date.parse(value ?? "");
  return Number.isFinite(n) ? n : null;
}

/** Duration of one attempt (startedAt -> finishedAt), or null if unusable. */
export function taskDurationMs(task) {
  if (!task) return null;
  const start = parseMs(task.startedAt);
  const end = parseMs(task.finishedAt);
  if (start === null || end === null || end <= start) return null;
  return end - start;
}

/** Sorted durations (ms) of succeeded tasks — the only estimate samples. */
export function completedDurations(tasks) {
  return (tasks ?? [])
    .filter((t) => t && t.status === "succeeded")
    .map(taskDurationMs)
    .filter((n) => n !== null && n > 0)
    .sort((a, b) => a - b);
}

function quantile(sorted, q) {
  if (sorted.length === 0) return null;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1];
  return next === undefined ? sorted[base] : sorted[base] + rest * (next - sorted[base]);
}

/**
 * Summarize a set of completed durations into an estimate basis.
 * Returns { samples, totalMs, lowMs, highMs, confidence } — all null/0 when
 * there is no data (the caller must show "estimating", not a guess).
 */
export function estimateFromDurations(durationsMs) {
  const d = [...(durationsMs ?? [])]
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (d.length === 0) {
    return { samples: 0, totalMs: null, lowMs: null, highMs: null, confidence: "none" };
  }
  const totalMs = quantile(d, 0.5);
  if (d.length < 3) {
    // 1-2 samples: point value is unreliable — widen symmetrically.
    return { samples: d.length, totalMs, lowMs: totalMs * 0.5, highMs: totalMs * 2, confidence: "low" };
  }
  return {
    samples: d.length,
    totalMs,
    lowMs: quantile(d, 0.25),
    highMs: quantile(d, 0.75),
    confidence: d.length >= 5 ? "higher" : "medium",
  };
}

/**
 * Progress/ETA view model for one task given every known task.
 *
 * mode: "none" | "queued" | "running-estimated" | "running-estimating" |
 *       "done" (succeeded/failed/cancelled)
 * percent: 0-100, or null when indeterminate (estimating) — the UI renders
 * an indeterminate bar then, never a fabricated percentage.
 */
export function estimateTaskProgress(task, allTasks, nowMs = Date.now()) {
  if (!task) {
    return {
      mode: "none", percent: null, elapsedMs: null, waitingMs: null,
      remainingMs: null, remainingLowMs: null, remainingHighMs: null,
      etaMs: null, etaLowMs: null, etaHighMs: null, overdue: false,
      estimate: estimateFromDurations(completedDurations(allTasks)),
    };
  }

  const estimate = estimateFromDurations(completedDurations(allTasks));
  const startedMs = parseMs(task.startedAt);
  const createdMs = parseMs(task.createdAt);
  const finishedMs = parseMs(task.finishedAt);
  const baseMs = { mode: "none", percent: null, elapsedMs: null, waitingMs: null, remainingMs: null, remainingLowMs: null, remainingHighMs: null, etaMs: null, etaLowMs: null, etaHighMs: null, overdue: false, estimate };

  if (task.status === "succeeded" || task.status === "failed" || task.status === "cancelled") {
    const elapsedMs = taskDurationMs(task) ?? (finishedMs !== null && createdMs !== null && finishedMs > createdMs ? finishedMs - createdMs : null);
    return { ...baseMs, mode: "done", percent: 100, elapsedMs };
  }

  if (task.status === "queued") {
    return { ...baseMs, mode: "queued", percent: 0, waitingMs: createdMs !== null ? Math.max(0, nowMs - createdMs) : null };
  }

  if (task.status === "running") {
    const anchor = startedMs ?? createdMs;
    const elapsedMs = anchor !== null ? Math.max(0, nowMs - anchor) : null;
    if (estimate.totalMs === null || elapsedMs === null) {
      return { ...baseMs, mode: "running-estimating", percent: null, elapsedMs };
    }
    const remainingMs = Math.max(0, estimate.totalMs - elapsedMs);
    const remainingLowMs = Math.max(0, estimate.lowMs - elapsedMs);
    const remainingHighMs = Math.max(0, estimate.highMs - elapsedMs);
    return {
      ...baseMs,
      mode: "running-estimated",
      // Cap at 95% while running: 100% would claim a finish that has not happened.
      percent: Math.min(95, Math.round((elapsedMs / estimate.totalMs) * 100)),
      elapsedMs,
      remainingMs,
      remainingLowMs,
      remainingHighMs,
      etaMs: nowMs + remainingMs,
      etaLowMs: nowMs + remainingLowMs,
      etaHighMs: nowMs + remainingHighMs,
      overdue: elapsedMs > estimate.highMs,
    };
  }

  return { ...baseMs, mode: "running-estimating", elapsedMs: startedMs !== null ? Math.max(0, nowMs - startedMs) : null };
}

/** Compact human duration: "45s", "1m 30s", "1h 5m". Null/invalid -> "—". */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const totalSeconds = Math.round(ms / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

/** Local clock time for an epoch-ms ETA, e.g. "14:32". */
export function formatClockTime(epochMs) {
  if (!Number.isFinite(epochMs)) return "—";
  return new Date(epochMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/* ===== inlined from public/notifications.js (verbatim; see note above) ===== */
"use strict";

/**
 * Which AJAX events deserve a desktop notification, and how duplicates are
 * suppressed. Pure logic (no DOM/Notification API) so it is unit-testable;
 * public/app.js owns the actual `new Notification(...)` call and the
 * opt-in toggle (default off, permission required).
 *
 * Anti-spam rules:
 *  - Only explicit task lifecycle types notify (see KIND_BY_TYPE). Bridged
 *    opencode.* tool/session chatter and every other generic SSE message
 *    never notify.
 *  - task.created and task.running are one "started" notification per task
 *    per cycle. Each terminal kind (completed/failed/cancelled) fires once
 *    per cycle. retry_scheduled fires once per attempt.
 *  - Baseline: on page load the first task snapshot (observeTasks) or an
 *    explicit establishBaseline() call records every task that already
 *    exists. Those pre-existing tasks never notify in this page session —
 *    not their replayed history, and not a later completion of a task that
 *    was already running when the page connected. A manual retry or a
 *    follow-up instruction starts a new cycle for that task (its dedupe
 *    keys and baseline exclusion are cleared), so genuine transitions of
 *    the new cycle notify again.
 *  - High-water mark: a monotonic cursor over the server event sequence
 *    suppresses anything already processed (SSE reconnect replay, per-task
 *    stream replay, polling+SSE double delivery). A server restart resets
 *    the sequence; a fresh first event at/below the persisted cursor is
 *    recognised as a new sequence lifetime instead of suppressing forever.
 *  - Freshness: an event (or polling transition, judged by the task's real
 *    started/finished timestamp) whose actual occurrence is older than
 *    eventMaxAgeMs never pops a desktop notification — replay batches and
 *    hidden-tab catch-ups stay silent in the UI instead of bursting.
 *  - Polling transitions share the same dedupe keys as SSE events, so the
 *    two update paths can never double-notify. A task first seen by polling
 *    after the baseline only notifies if it was genuinely created after
 *    the baseline (createdAt), not if snapshot limits hid a pre-existing
 *    task from the baseline snapshot.
 *  - Titles are always resolved by the event's own taskId (caller-provided
 *    current record first, then this tracker's per-task title map), never
 *    from whatever task happens to be selected in the UI.
 *  - Minimal state ({cursorSeq, recent dedupe keys} only — no secrets, no
 *    task contents) may be persisted via an injected localStorage-like
 *    storage so a page reload does not re-notify recent transitions.
 */

const KIND_BY_TYPE = new Map([
  ["task.created", "started"],
  ["task.running", "started"],
  ["task.succeeded", "completed"],
  ["task.failed", "failed"],
  ["task.cancelled", "cancelled"],
  ["task.retry_scheduled", "retry_scheduled"],
]);

const KIND_BY_STATUS = new Map([
  ["running", "started"],
  ["succeeded", "completed"],
  ["failed", "failed"],
  ["cancelled", "cancelled"],
]);

const HEADINGS = {
  started: "AJAX — task started",
  completed: "AJAX — task completed",
  failed: "AJAX — task failed",
  cancelled: "AJAX — task cancelled",
  retry_scheduled: "AJAX — task will retry",
};

const STATUS_BY_KIND = {
  started: "running",
  completed: "succeeded",
  failed: "failed",
  cancelled: "cancelled",
  retry_scheduled: "queued",
};

// A manual retry or a follow-up instruction re-queues a finished task for a
// new cycle on the same task id. These never notify themselves; they clear
// the previous cycle's dedupe keys / baseline exclusion so the new cycle's
// genuine transitions can notify.
const CYCLE_RESET_TYPES = new Set(["task.retry", "task.instruction"]);

const TERMINAL_STATUSES = new Set(["succeeded", "failed", "cancelled"]);

export const NOTIFICATION_STORAGE_KEY = "ajax_notify_state_v1";
const MAX_PERSISTED_KEYS = 200;
const MAX_TITLES = 500;
// Events/transitions that actually happened longer ago than this are stale
// deliveries (replay, reconnect catch-up, hidden-tab polling), not news.
const DEFAULT_EVENT_MAX_AGE_MS = 120000;
// Small grace when comparing task timestamps against the baseline moment.
const BASELINE_GRACE_MS = 2000;

export function kindForEventType(type) {
  return KIND_BY_TYPE.get(type) ?? null;
}

export function notificationKey(taskId, kind, data = {}) {
  if (kind === "retry_scheduled") {
    return `${taskId}:retry_scheduled:${data?.attempt ?? data?.seq ?? "x"}`;
  }
  return `${taskId}:${kind}`;
}

function shortTitle(title) {
  const s = String(title ?? "").trim().replace(/\s+/g, " ");
  if (!s) return "Untitled task";
  return s.length > 120 ? `${s.slice(0, 117)}…` : s;
}

function parseTime(value) {
  const n = typeof value === "number" ? value : Date.parse(value ?? "");
  return Number.isFinite(n) ? n : null;
}

export class NotificationTracker {
  constructor({ now = () => Date.now(), maxKeys = 500, storage = null, storageKey = NOTIFICATION_STORAGE_KEY, eventMaxAgeMs = DEFAULT_EVENT_MAX_AGE_MS } = {}) {
    this._now = now;
    this.startedAt = this._now();
    this.maxKeys = maxKeys;
    this.eventMaxAgeMs = eventMaxAgeMs;
    this._storage = storage;
    this._storageKey = storageKey;
    this.seenKeys = new Set();
    this.keyOrder = [];
    this.cursorSeq = 0;
    this._seqChecked = false;
    this.lastStatus = new Map();
    this.titles = new Map();
    this.baselineTaskIds = new Set();
    this.baselineEstablished = false;
    this.baselineAtMs = null;
    this._loadPersisted();
  }

  /* ---------------- persistence (minimal cursor/dedupe only) ---------------- */

  _loadPersisted() {
    if (!this._storage) return;
    try {
      const raw = this._storage.getItem(this._storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Number.isFinite(parsed?.cursorSeq) && parsed.cursorSeq > 0) this.cursorSeq = parsed.cursorSeq;
      if (Array.isArray(parsed?.keys)) {
        for (const key of parsed.keys.slice(-MAX_PERSISTED_KEYS)) {
          if (typeof key === "string" && key) this._remember(key);
        }
      }
    } catch {
      // Corrupt/unavailable storage must never break the dashboard.
    }
  }

  persist() {
    if (!this._storage) return;
    try {
      const keys = this.keyOrder.filter((k) => this.seenKeys.has(k)).slice(-MAX_PERSISTED_KEYS);
      this._storage.setItem(this._storageKey, JSON.stringify({ v: 1, cursorSeq: this.cursorSeq, keys }));
    } catch {
      // Storage full/blocked: in-memory dedupe still protects this session.
    }
  }

  /* ---------------- internal helpers ---------------- */

  _remember(key) {
    if (this.seenKeys.has(key)) return false;
    this.seenKeys.add(key);
    this.keyOrder.push(key);
    while (this.keyOrder.length > this.maxKeys) {
      const oldest = this.keyOrder.shift();
      this.seenKeys.delete(oldest);
    }
    return true;
  }

  _setTitle(taskId, title) {
    const s = String(title ?? "").trim();
    if (!taskId || !s) return;
    this.titles.set(taskId, s);
    while (this.titles.size > MAX_TITLES) {
      this.titles.delete(this.titles.keys().next().value);
    }
  }

  _clearTaskKeys(taskId) {
    const prefix = `${taskId}:`;
    for (const key of [...this.seenKeys]) {
      if (key.startsWith(prefix)) this.seenKeys.delete(key);
    }
    this.keyOrder = this.keyOrder.filter((k) => this.seenKeys.has(k));
  }

  _cycleReset(taskId) {
    this.baselineTaskIds.delete(taskId);
    this._clearTaskKeys(taskId);
    this.lastStatus.set(taskId, "queued");
    this.persist();
  }

  _notification(taskId, kind, title) {
    return {
      key: notificationKey(taskId, kind),
      taskId,
      kind,
      heading: HEADINGS[kind],
      body: shortTitle(title ?? this.titles.get(taskId)),
    };
  }

  _fireOnce(taskId, kind, title, data = {}) {
    if (!kind || !taskId) return null;
    if (!this._remember(notificationKey(taskId, kind, data))) return null;
    this.persist();
    const n = this._notification(taskId, kind, title);
    if (kind === "retry_scheduled") n.key = notificationKey(taskId, kind, data);
    return n;
  }

  /** Actual occurrence time of a polled transition, for staleness gating. */
  _transitionTime(task) {
    if (task.status === "succeeded" || task.status === "failed" || task.status === "cancelled") {
      return parseTime(task.finishedAt) ?? parseTime(task.updatedAt);
    }
    if (task.status === "running") return parseTime(task.startedAt) ?? parseTime(task.updatedAt);
    return parseTime(task.updatedAt) ?? parseTime(task.nextAttemptAt);
  }

  _isStaleTransition(task) {
    const ts = this._transitionTime(task);
    if (ts === null) return false;
    if (this.baselineAtMs !== null && ts < this.baselineAtMs - BASELINE_GRACE_MS) return true;
    return ts < this._now() - this.eventMaxAgeMs;
  }

  _isStaleEvent(ts) {
    if (ts === null) return false;
    if (this.baselineAtMs !== null && ts < this.baselineAtMs - BASELINE_GRACE_MS) return true;
    return ts < this._now() - this.eventMaxAgeMs;
  }

  /** Dedupe list by task id (last occurrence wins, like the UI's Map). */
  _dedupeTasks(tasks) {
    const byId = new Map();
    for (const t of tasks ?? []) {
      if (t?.id) byId.set(t.id, t);
    }
    return [...byId.values()];
  }

  _establish(list) {
    this.baselineEstablished = true;
    this.baselineAtMs = this._now();
    for (const t of list) {
      this.baselineTaskIds.add(t.id);
      this.lastStatus.set(t.id, t.status);
      this._setTitle(t.id, t.title);
      const kind = KIND_BY_STATUS.get(t.status);
      if (kind) this._remember(notificationKey(t.id, kind));
    }
    this.persist();
  }

  /**
   * Establish the initial-load baseline without a snapshot (tests, or a
   * caller that snapshots separately). Tasks passed here are treated as
   * pre-existing and never notify in this session. No-op once established;
   * the first observeTasks() call establishes implicitly.
   */
  establishBaseline(tasks = []) {
    if (this.baselineEstablished) return;
    this._establish(this._dedupeTasks(tasks));
  }

  /**
   * Feed one server event {seq, ts, type, taskId, data}. `taskTitle` is the
   * caller's current title for THIS event's taskId (never a selected-task
   * guess). Returns a notification {key, taskId, kind, heading, body} or
   * null. Non-notifiable events still advance the sequence cursor.
   */
  handleEvent(event, taskTitle) {
    if (!event || typeof event.type !== "string") return null;
    const seq = Number(event.seq);
    const hasSeq = Number.isFinite(seq);
    const ts = parseTime(event.ts);

    if (hasSeq) {
      if (!this._seqChecked) {
        this._seqChecked = true;
        // Persisted cursor from a previous page session vs. a restarted
        // server (sequence reset to 0): a fresh event at/below the old
        // cursor means a new sequence lifetime, not a replay. Adopt it
        // instead of suppressing every new event for the old cursor span.
        if (seq <= this.cursorSeq && ts !== null && Math.abs(this._now() - ts) <= this.eventMaxAgeMs) {
          this.cursorSeq = seq - 1;
        }
      }
      if (seq <= this.cursorSeq) return null; // already processed (replay/reconnect)
      this.cursorSeq = seq;
    }

    if (!event.taskId) return null;
    const taskId = event.taskId;
    this._setTitle(taskId, taskTitle ?? event.data?.title);

    if (CYCLE_RESET_TYPES.has(event.type)) {
      if (this.baselineEstablished && !this._isStaleEvent(ts)) this._cycleReset(taskId);
      return null;
    }

    const kind = kindForEventType(event.type);
    if (!kind) return null;

    this.lastStatus.set(taskId, STATUS_BY_KIND[kind]);

    // Before the baseline snapshot every event is history-in-flight: record
    // cursor/title/status above, but never notify.
    if (!this.baselineEstablished) return null;
    if (this._isStaleEvent(ts)) return null;
    // Pre-existing task (present at baseline): silent this session unless a
    // retry/follow-up cycle reset above re-activated it.
    if (this.baselineTaskIds.has(taskId)) return null;

    if (kind === "retry_scheduled") {
      return this._fireOnce(taskId, kind, taskTitle ?? event.data?.title, { attempt: event.data?.attempt, seq: event.seq });
    }
    return this._fireOnce(taskId, kind, taskTitle ?? event.data?.title);
  }

  _pollFire(task, prevStatus) {
    if (task.status === "queued" && prevStatus === "running") {
      // running -> queued only happens via the executor's retry scheduling.
      return this._fireOnce(task.id, "retry_scheduled", task.title, { attempt: task.attempts });
    }
    return this._fireOnce(task.id, KIND_BY_STATUS.get(task.status) ?? null, task.title);
  }

  /**
   * Feed the latest polled task list. The first call only establishes the
   * baseline. Later calls notify on status transitions; keys shared with
   * handleEvent() prevent duplicates when SSE already delivered the event.
   */
  observeTasks(tasks) {
    const list = this._dedupeTasks(tasks);
    if (!this.baselineEstablished) {
      this._establish(list);
      return [];
    }
    const out = [];
    for (const t of list) {
      this._setTitle(t.id, t.title);
      const prev = this.lastStatus.get(t.id);

      if (prev === undefined) {
        // First appearance after the baseline snapshot.
        this.lastStatus.set(t.id, t.status);
        const createdTs = parseTime(t.createdAt);
        const preExisting =
          this.baselineTaskIds.has(t.id) ||
          (createdTs !== null && createdTs < this.baselineAtMs - BASELINE_GRACE_MS);
        if (preExisting) {
          // Hidden from the baseline snapshot by list limits, but it
          // existed before this page connected: register silently.
          this.baselineTaskIds.add(t.id);
          const kind = KIND_BY_STATUS.get(t.status);
          if (kind) this._remember(notificationKey(t.id, kind));
          continue;
        }
        // Genuinely created after the baseline: its current status is news
        // (queued itself never notifies; running/terminal do).
        if (!this._isStaleTransition(t)) {
          const n = this._pollFire(t, null);
          if (n) out.push(n);
        }
        continue;
      }

      this.lastStatus.set(t.id, t.status);
      if (prev === t.status) continue;

      // Terminal -> queued is a manual retry / follow-up: a new cycle.
      if (TERMINAL_STATUSES.has(prev) && t.status === "queued") {
        this._cycleReset(t.id);
        continue;
      }
      if (this.baselineTaskIds.has(t.id)) continue;
      if (this._isStaleTransition(t)) continue;
      const n = this._pollFire(t, prev);
      if (n) out.push(n);
    }
    return out;
  }
}

/* ===== inlined from public/task-form.js (verbatim; see note above) ===== */
"use strict";

/**
 * Turn the dashboard's single "New task" goal box (+ collapsed options)
 * into the existing POST /api/tasks payload. Pure and unit-testable; the
 * server-side validation in src/validate.js remains authoritative.
 *
 * The goal text becomes the instruction verbatim. The title is the
 * explicit title option when given, otherwise the goal's first non-empty
 * line (collapsed, capped at the server's 200-char title limit).
 * Untouched options are omitted entirely, preserving the server-configured
 * defaults (AJAX_DEFAULT_AGENT / AJAX_DEFAULT_MODEL_* applied by the
 * executor at session creation) exactly as the previous form behaved.
 */

export const TITLE_MAX = 200;

function capTitle(text) {
  const s = String(text ?? "").trim().replace(/\s+/g, " ");
  if (s.length <= TITLE_MAX) return s;
  return `${s.slice(0, TITLE_MAX - 3).trimEnd()}...`;
}

export function deriveTitle(goal) {
  const firstLine = String(goal ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  return capTitle(firstLine ?? "");
}

function optString(value) {
  const s = String(value ?? "").trim();
  return s ? s : undefined;
}

function optPositiveInt(value, field) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${field} must be a positive whole number.`);
  return n;
}

/**
 * Build the POST /api/tasks body. Throws Error with a user-ready message
 * for blank goals or a half-specified model (same rule the old form used).
 */
export function buildTaskPayload({ goal, title, workspace, agent, modelId, providerId, maxAttempts, timeoutMin } = {}) {
  const instruction = String(goal ?? "");
  if (!instruction.trim()) throw new Error("Describe the goal first — the task box is empty.");

  const body = {
    title: optString(title) ? capTitle(title) : deriveTitle(instruction),
    instruction,
  };

  const ws = optString(workspace);
  if (ws) body.workspace = ws;
  const ag = optString(agent);
  if (ag) body.agent = ag;

  const model = optString(modelId);
  const provider = optString(providerId);
  if (Boolean(model) !== Boolean(provider)) {
    throw new Error("Model needs both an ID and a provider ID (or leave both blank to use the configured default).");
  }
  if (model && provider) body.model = { id: model, providerID: provider };

  const attempts = optPositiveInt(maxAttempts, "Max attempts");
  if (attempts !== undefined) body.maxAttempts = attempts;
  const timeout = optPositiveInt(timeoutMin, "Timeout (minutes)");
  if (timeout !== undefined) body.timeoutMs = timeout * 60000;

  return body;
}

const $ = (id) => document.getElementById(id);
let token = localStorage.getItem("ajax_token") ?? "";
let selectedTaskId = null;
let selectedSessionId = null;
let eventSource = null;
let refreshTimer = null;
let clockTimer = null;
let tasksById = new Map();
let taskTotals = { queued: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0 };
let focusedTaskId = null; // active task shown in the progress bar (auto-picked until user clicks one)
let progressFocusId = null;

// Desktop notifications: opt-in only (default off). The tracker decides
// what is worth notifying and dedupes across SSE + polling; the browser
// Notification API is only touched here, after permission is granted.
// The tracker persists only its sequence cursor + recent dedupe keys (no
// secrets, no task contents) so a reload cannot re-notify recent events.
function safeNotifyStorage() {
  try {
    const ls = window.localStorage;
    return {
      getItem: (k) => ls.getItem(k),
      setItem: (k, v) => ls.setItem(k, v),
    };
  } catch {
    return null;
  }
}
const notifyTracker = new NotificationTracker({ storage: safeNotifyStorage() });
let notifyEnabled = localStorage.getItem("ajax_notify_enabled") === "1";

// Local dashboard session: on a loopback server the browser exchanges the
// server's own configured operator credential for an HttpOnly cookie
// (see POST /api/dashboard/bootstrap). No secret ever reaches this page.
// The pasted-token flow remains as fallback when bootstrap is unavailable.
let sessionAuthed = false;
let sessionSettled = false;
function authed() {
  return Boolean(token) || sessionAuthed;
}

async function establishDashboardSession() {
  try {
    const existing = await fetch("/api/dashboard/session", { headers: { "X-AJAX-Dashboard": "1" } });
    if (existing.ok) {
      sessionAuthed = true;
      sessionSettled = true;
      return;
    }
  } catch { /* fall through to bootstrap / token fallback */ }
  // Always try bootstrap when there is no cookie session — even if a token
  // is stored. A previously saved token may be stale/rotated, and skipping
  // bootstrap for it strands the page on a dead bearer (every API 401).
  try {
    const res = await fetch("/api/dashboard/bootstrap", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-AJAX-Dashboard": "1" },
      body: "{}",
    });
    if (res.ok) {
      sessionAuthed = true;
      // The local session supersedes any saved token; drop it so a dead
      // bearer can never shadow the cookie or resurrect the token form.
      if (token) {
        token = "";
        localStorage.removeItem("ajax_token");
        const input = $("tokenInput");
        if (input) input.value = "";
      }
    }
  } catch { /* fallback token form stays visible */ }
  sessionSettled = true;
}

function reflectSessionUI() {
  const form = $("tokenForm");
  if (form) form.hidden = sessionAuthed;
}

function toast(message, isError = false) {
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " error" : "");
  el.textContent = message;
  $("toasts").appendChild(el);
  setTimeout(() => el.remove(), 6000);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      // Custom header required on cookie-authenticated mutations (CSRF).
      "X-AJAX-Dashboard": "1",
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
  }
  return json;
}

function setPill(id, text, kind) {
  const el = $(id);
  el.textContent = text;
  el.className = "pill " + (kind === "ok" ? "pill-ok" : kind === "bad" ? "pill-bad" : "");
}

async function refreshHealth() {
  try {
    // The connected (ok) indicator is painted only after this authenticated
    // detail call succeeds — never from the public /health probe alone.
    const detail = await api("/api/health?detail=1");
    setPill("ajaxStatus", `AJAX: online (v${detail.version})`, "ok");
    const oc = detail.opencode;
    setPill("opencodeStatus", oc.ok ? `OpenCode: online (v${oc.version})` : `OpenCode: offline`, oc.ok ? "ok" : "bad");
  } catch (err) {
    // Public /health only distinguishes unreachable from unauthenticated;
    // by itself it must never paint the connected/ok indicator.
    let reachable = false;
    try { reachable = (await fetch("/health")).ok; } catch { /* server unreachable */ }
    if (reachable) {
      setPill("ajaxStatus", "AJAX: authentication required", "");
      setPill("opencodeStatus", authed() ? `OpenCode: ${err.message}` : "OpenCode: connect with a token", authed() ? "bad" : "");
    } else {
      setPill("ajaxStatus", "AJAX: offline", "bad");
      setPill("opencodeStatus", "OpenCode: offline", "bad");
    }
  }
}

async function detectRole() {
  if (!authed()) { $("roleLabel").textContent = ""; $("auditPanel").hidden = true; return; }
  try {
    await api("/api/config");
    $("roleLabel").textContent = "role: admin";
    $("auditPanel").hidden = false;
    loadAudit();
  } catch {
    $("roleLabel").textContent = "connected";
    $("auditPanel").hidden = true;
  }
}

async function loadAudit() {
  try {
    const { entries } = await api("/api/audit?limit=100");
    $("auditList").innerHTML =
      "<table><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Outcome</th></tr></thead><tbody>" +
      entries.map((e) => `<tr><td>${escapeHtml(e.ts)}</td><td>${escapeHtml(e.actor ? e.actor.role : "—")}</td><td>${escapeHtml(e.action)}</td><td>${escapeHtml(e.target ?? "")}</td><td>${escapeHtml(e.outcome)}</td></tr>`).join("") +
      "</tbody></table>";
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------------- active-task progress ---------------- */

function activeTasks() {
  return [...tasksById.values()]
    .filter((t) => t.status === "queued" || t.status === "running")
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}

function pickFocusTask() {
  const active = activeTasks();
  if (!active.length) return null;
  return (
    active.find((t) => t.id === focusedTaskId) ??
    active.find((t) => t.id === selectedTaskId) ??
    active.find((t) => t.status === "running") ??
    active[0]
  );
}

function estimateBasisText(estimate) {
  if (!estimate || estimate.samples === 0) return "no completed tasks yet";
  const noun = estimate.samples === 1 ? "completed task" : "completed tasks";
  if (estimate.confidence === "low") return `based on only ${estimate.samples} ${noun} — range widened`;
  return `median of ${estimate.samples} ${noun}`;
}

function progressValues(task, est, now) {
  const estimate = est.estimate;
  let elapsedLabel = "Elapsed";
  let elapsedValue = "—";
  let etaLabel = "ETA (estimate)";
  let etaValue = "Estimating";
  let meta = "";

  if (task.status === "queued") {
    elapsedLabel = "Waiting";
    elapsedValue = est.waitingMs !== null ? formatDuration(est.waitingMs) : "—";
    etaValue = estimate.totalMs !== null ? `~${formatDuration(estimate.totalMs)} once running` : "Estimating";
    meta = estimate.totalMs !== null
      ? `Queued — execution estimate ~${formatDuration(estimate.totalMs)} total (${estimateBasisText(estimate)}).`
      : "Queued. Estimating — no completed tasks yet to base an estimate on.";
  } else if (est.mode === "running-estimating") {
    elapsedValue = est.elapsedMs !== null ? formatDuration(est.elapsedMs) : "—";
    meta = "Estimating — no completed tasks yet, so no ETA is shown rather than guessing.";
  } else if (est.mode === "running-estimated") {
    elapsedValue = formatDuration(est.elapsedMs);
    etaValue = est.remainingMs === 0
      ? "any moment"
      : est.etaLowMs < est.etaHighMs
        ? `${formatClockTime(est.etaLowMs)}–${formatClockTime(est.etaHighMs)}`
        : formatClockTime(est.etaMs);
    meta = est.overdue
      ? `Running longer than estimate — elapsed ${formatDuration(est.elapsedMs)} vs estimated ~${formatDuration(estimate.totalMs)} (range ${formatDuration(estimate.lowMs)}–${formatDuration(estimate.highMs)}; ${estimateBasisText(estimate)}).`
      : `~${formatDuration(est.remainingMs)} remaining (range ${formatDuration(est.remainingLowMs)}–${formatDuration(est.remainingHighMs)}) · estimate · ${estimateBasisText(estimate)}.`;
  }
  void now;
  return { elapsedLabel, elapsedValue, etaLabel, etaValue, meta };
}

function timeBlock(label, value, valueId) {
  const block = document.createElement("div");
  block.className = "time-block";
  const labelEl = document.createElement("span");
  labelEl.className = "label";
  labelEl.textContent = label;
  const valueEl = document.createElement("span");
  valueEl.className = "value";
  valueEl.id = valueId;
  valueEl.textContent = value;
  block.append(labelEl, valueEl);
  return block;
}

function renderProgress() {
  const container = $("activeProgress");
  if (!container) return;
  container.innerHTML = "";
  progressFocusId = null;

  if (!authed()) {
    const p = document.createElement("p");
    p.className = "active-empty";
    p.textContent = sessionSettled ? "Connect with a token to see the active task." : "Connecting…";
    container.appendChild(p);
    return;
  }

  const focus = pickFocusTask();
  if (!focus) {
    const empty = document.createElement("div");
    empty.className = "active-empty";
    empty.textContent = "Idle — no task running.";
    container.appendChild(empty);
    const last = [...tasksById.values()]
      .filter((t) => t.finishedAt)
      .sort((a, b) => (a.finishedAt < b.finishedAt ? 1 : -1))[0];
    if (last) {
      const hint = document.createElement("p");
      hint.className = "hint";
      hint.textContent = `Last ${last.status}: ${last.title} · ${formatTimestamp(last.finishedAt)}`;
      container.appendChild(hint);
    }
    return;
  }

  progressFocusId = focus.id;
  const now = Date.now();
  const est = estimateTaskProgress(focus, [...tasksById.values()], now);
  const values = progressValues(focus, est, now);

  const top = document.createElement("div");
  top.className = "active-top";
  const statusEl = document.createElement("span");
  statusEl.className = `status status-${focus.status}`;
  statusEl.textContent = focus.status;
  const titleEl = document.createElement("span");
  titleEl.className = "active-title";
  titleEl.textContent = focus.title;
  const times = document.createElement("div");
  times.className = "active-times";
  times.append(
    timeBlock(values.elapsedLabel, values.elapsedValue, "activeElapsedValue"),
    timeBlock(values.etaLabel, values.etaValue, "activeEtaValue"),
  );
  top.append(statusEl, titleEl, times);

  const track = document.createElement("div");
  track.className = "progress-track";
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", `Progress for ${focus.title}`);
  if (est.percent !== null) track.setAttribute("aria-valuenow", String(est.percent));
  const fill = document.createElement("div");
  fill.id = "activeBarFill";
  fill.className = "progress-fill" + (est.mode === "running-estimating" ? " indeterminate" : "");
  if (est.mode !== "running-estimating") fill.style.width = `${est.percent ?? 0}%`;
  track.appendChild(fill);

  const meta = document.createElement("p");
  meta.className = "active-meta";
  meta.id = "activeMetaText";
  meta.textContent = values.meta;

  container.append(top, track, meta);

  const others = activeTasks().filter((t) => t.id !== focus.id);
  if (others.length) {
    const also = document.createElement("div");
    also.className = "active-also";
    const label = document.createElement("span");
    label.textContent = "Also active:";
    also.appendChild(label);
    for (const other of others) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "also-chip";
      chip.textContent = `${other.status} · ${other.title}`;
      chip.title = other.title;
      chip.addEventListener("click", () => {
        focusedTaskId = other.id;
        renderProgress();
      });
      also.appendChild(chip);
    }
    container.appendChild(also);
  }
}

/** 1-second clock: patch the running task's numbers without rebuilding the page. */
function tickProgress() {
  const focus = pickFocusTask();
  if (!focus || focus.id !== progressFocusId || !$("activeBarFill")) {
    renderProgress();
    return;
  }
  const now = Date.now();
  const est = estimateTaskProgress(focus, [...tasksById.values()], now);
  const values = progressValues(focus, est, now);
  const elapsedEl = $("activeElapsedValue");
  const etaEl = $("activeEtaValue");
  const metaEl = $("activeMetaText");
  const fill = $("activeBarFill");
  if (elapsedEl) elapsedEl.textContent = values.elapsedValue;
  if (etaEl) etaEl.textContent = values.etaValue;
  if (metaEl) metaEl.textContent = values.meta;
  if (fill && est.mode !== "running-estimating") fill.style.width = `${est.percent ?? 0}%`;
}

function formatTimestamp(iso) {
  const d = new Date(iso ?? "");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/* ---------------- task list ---------------- */

function sortedForList(tasks) {
  const rank = (t) => (t.status === "running" ? 0 : t.status === "queued" ? 1 : 2);
  return [...tasks].sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (rank(a) < 2) return a.createdAt < b.createdAt ? -1 : 1; // oldest active first
    const aEnd = a.finishedAt ?? a.createdAt;
    const bEnd = b.finishedAt ?? b.createdAt;
    return aEnd < bEnd ? 1 : -1; // most recently finished first
  });
}

function rowTimeText(task, now) {
  if (task.status === "running") return `started ${formatTimestamp(task.startedAt ?? task.createdAt)}`;
  if (task.status === "queued") return `queued ${formatTimestamp(task.createdAt)}`;
  return formatTimestamp(task.finishedAt ?? task.createdAt);
}

function rowDurationText(task, allTasks, now) {
  const est = estimateTaskProgress(task, allTasks, now);
  if (task.status === "queued") return est.waitingMs !== null ? `${formatDuration(est.waitingMs)} waiting` : "";
  if (est.mode === "running-estimating") return `${est.elapsedMs !== null ? formatDuration(est.elapsedMs) : ""} elapsed`;
  if (est.mode === "running-estimated") return `${formatDuration(est.elapsedMs)} elapsed`;
  return est.elapsedMs !== null ? formatDuration(est.elapsedMs) : "";
}

function renderTaskList() {
  const el = $("taskList");
  if (!el) return;
  el.innerHTML = "";

  const parts = [];
  if (taskTotals.running) parts.push(`${taskTotals.running} running`);
  if (taskTotals.queued) parts.push(`${taskTotals.queued} queued`);
  if (taskTotals.succeeded) parts.push(`${taskTotals.succeeded} completed`);
  if (taskTotals.failed + taskTotals.cancelled) parts.push(`${taskTotals.failed + taskTotals.cancelled} failed/cancelled`);
  $("taskCounts").textContent = parts.join(" · ");

  if (!authed()) {
    const p = document.createElement("p");
    p.className = "list-empty";
    p.textContent = sessionSettled ? "Connect with a token to load tasks." : "Connecting…";
    el.appendChild(p);
    return;
  }

  const tasks = sortedForList([...tasksById.values()]);
  if (!tasks.length) {
    const p = document.createElement("p");
    p.className = "list-empty";
    p.textContent = "No tasks yet — describe a goal above.";
    el.appendChild(p);
    return;
  }

  const now = Date.now();
  const all = [...tasksById.values()];
  for (const task of tasks) {
    const row = document.createElement("div");
    row.className = "task-row" + (task.id === selectedTaskId ? " selected" : "");
    row.tabIndex = 0;
    row.setAttribute("role", "button");

    const statusEl = document.createElement("span");
    statusEl.className = `status status-${task.status}`;
    statusEl.textContent = task.status;

    const titleEl = document.createElement("span");
    titleEl.className = "t";
    titleEl.textContent = task.title;

    const durEl = document.createElement("span");
    durEl.className = "dur";
    durEl.textContent = rowDurationText(task, all, now);

    const whenEl = document.createElement("span");
    whenEl.className = "when";
    whenEl.textContent = rowTimeText(task, now);

    row.append(statusEl, titleEl, durEl, whenEl);
    const open = () => selectTask(task.id);
    row.addEventListener("click", open);
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    });
    el.appendChild(row);
  }
}

async function loadTasks() {
  if (!authed()) return;
  try {
    const [running, queued, succeeded, failed, cancelled] = await Promise.all([
      api("/api/tasks?status=running&limit=50"),
      api("/api/tasks?status=queued&limit=50"),
      api("/api/tasks?status=succeeded&limit=30"),
      api("/api/tasks?status=failed&limit=15"),
      api("/api/tasks?status=cancelled&limit=15"),
    ]);
    taskTotals = {
      queued: queued.total, running: running.total, succeeded: succeeded.total,
      failed: failed.total, cancelled: cancelled.total,
    };
    const combined = [...running.tasks, ...queued.tasks, ...succeeded.tasks, ...failed.tasks, ...cancelled.tasks];
    tasksById = new Map(combined.map((t) => [t.id, t]));

    // Polling fallback for notifications: shared dedupe with the SSE path,
    // and the tracker's first snapshot is a silent baseline.
    for (const n of notifyTracker.observeTasks(combined)) fireDesktopNotification(n);

    renderProgress();
    renderTaskList();
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------------- desktop notifications ---------------- */

function fireDesktopNotification(notification) {
  if (!notification || !notifyEnabled) return;
  if (!("Notification" in window) || !window.isSecureContext) return;
  if (Notification.permission !== "granted") {
    refreshNotifyControl();
    return;
  }
  try {
    const notif = new Notification(notification.heading, { body: notification.body, tag: notification.key });
    notif.onclick = () => {
      window.focus();
      if (notification.taskId) {
        focusedTaskId = notification.taskId;
        selectTask(notification.taskId);
      }
      try { notif.close(); } catch { /* already gone */ }
    };
  } catch {
    // Notification construction unsupported in this context; the dashboard
    // state itself still updated via SSE/polling.
  }
}

function notificationsSupported() {
  return "Notification" in window && Boolean(window.isSecureContext);
}

function refreshNotifyControl() {
  const btn = $("notifyToggle");
  const status = $("notifyStatus");
  if (!btn || !status) return;
  btn.className = "";
  if (!notificationsSupported()) {
    btn.textContent = "Notifications unavailable";
    btn.classList.add("toggle-off");
    btn.setAttribute("aria-pressed", "false");
    status.textContent = "Desktop notifications need a browser with Notification support in a secure context (this dashboard on http://127.0.0.1 qualifies). In-app updates still work.";
    return;
  }
  if (Notification.permission === "denied") {
    btn.textContent = "Notifications blocked";
    btn.classList.add("toggle-off");
    btn.setAttribute("aria-pressed", "false");
    status.textContent = "Notifications are blocked for this site in the browser. Re-enable them in the browser's site settings, then toggle here.";
    return;
  }
  if (notifyEnabled && Notification.permission === "granted") {
    btn.textContent = "Notifications on";
    btn.classList.add("toggle-on");
    btn.setAttribute("aria-pressed", "true");
    status.textContent = "You'll get one desktop notification when a task starts, completes, fails, is cancelled, or is scheduled to retry. Clicking one opens that task here.";
    return;
  }
  btn.textContent = notifyEnabled ? "Notifications need permission" : "Notifications off";
  btn.classList.add("toggle-off");
  btn.setAttribute("aria-pressed", "false");
  status.textContent = notifyEnabled
    ? "Permission isn't granted yet — click the toggle above to allow notifications."
    : "Off by default. Click the toggle to allow desktop notifications for task events (your browser will ask for permission).";
}

$("notifyToggle")?.addEventListener("click", async () => {
  if (notifyEnabled && "Notification" in window && Notification.permission === "granted") {
    notifyEnabled = false;
    localStorage.setItem("ajax_notify_enabled", "0");
    refreshNotifyControl();
    toast("Desktop notifications off.");
    return;
  }
  if (!notificationsSupported()) {
    refreshNotifyControl();
    toast("Desktop notifications aren't supported in this browser/context.", true);
    return;
  }
  let permission = Notification.permission;
  if (permission === "default") {
    try { permission = await Notification.requestPermission(); } catch { permission = "denied"; }
  }
  if (permission === "granted") {
    notifyEnabled = true;
    localStorage.setItem("ajax_notify_enabled", "1");
    refreshNotifyControl();
    try {
      const welcome = new Notification("AJAX — notifications on", {
        body: "Desktop notifications are enabled for task events.",
        tag: "ajax-notifications-on",
      });
      welcome.onclick = () => { window.focus(); try { welcome.close(); } catch { /* ignore */ } };
    } catch {
      toast("Notifications enabled, but this browser would not display one.", true);
    }
  } else {
    notifyEnabled = false;
    localStorage.setItem("ajax_notify_enabled", "0");
    refreshNotifyControl();
    toast("Notification permission was not granted.", true);
  }
});

/* ---------------- sessions ---------------- */

async function loadSessions() {
  if (!authed()) return;
  try {
    const { sessions, active } = await api("/api/sessions?limit=30");
    const el = $("sessionsList");
    el.innerHTML = "";
    if (!sessions.length) {
      el.textContent = "No sessions returned by OpenCode.";
      return;
    }
    for (const s of sessions) {
      const div = document.createElement("div");
      div.className = "session-item";
      const busy = active && s.id in active;
      const dir = s.location?.directory ?? "";
      div.innerHTML = `<strong>${escapeHtml(s.title ?? "(untitled)")}</strong> ${busy ? '<span class="busy">● busy</span>' : ""}<br><code>${escapeHtml(s.id)}</code><br><span class="muted">${escapeHtml(dir)}</span>`;
      div.addEventListener("click", () => selectSession(s.id));
      el.appendChild(div);
    }
  } catch (err) {
    $("sessionsList").textContent = `Could not load sessions: ${err.message}`;
  }
}

function selectSession(id) {
  selectedSessionId = id;
  $("selectedSessionId").textContent = id;
  $("sessionActions").hidden = false;
}

/* ---------------- task detail ---------------- */

async function selectTask(id) {
  selectedTaskId = id;
  focusedTaskId = id;
  $("detailPanel").hidden = false;
  $("taskEvents").innerHTML = "";
  renderTaskList();
  renderProgress();
  await refreshTaskDetail();
  connectTaskEvents(id);
  loadTaskFiles();
  $("detailPanel").scrollIntoView({ behavior: "smooth", block: "nearest" });
}

$("detailCloseBtn")?.addEventListener("click", () => {
  selectedTaskId = null;
  $("detailPanel").hidden = true;
  taskStreamGeneration++;
  taskEventSource?.close();
  taskEventSource = null;
  renderTaskList();
  renderProgress();
});

async function refreshTaskDetail() {
  if (!selectedTaskId) return;
  try {
    const { task } = await api(`/api/tasks/${encodeURIComponent(selectedTaskId)}`);
    tasksById.set(task.id, task);
    $("taskDetail").innerHTML = `
      <p><strong>${escapeHtml(task.title)}</strong> <span class="status status-${escapeHtml(task.status)}">${escapeHtml(task.status)}</span></p>
      <p class="muted">ID: <code>${escapeHtml(task.id)}</code><br>
      Workspace: ${escapeHtml(task.workspace ?? "(OpenCode server default)")}<br>
      Session: ${task.sessionID ? `<code>${escapeHtml(task.sessionID)}</code>` : "—"}<br>
      Agent/Model: ${escapeHtml(task.agent ?? "default")} / ${task.model ? escapeHtml(task.model.providerID + "/" + task.model.id) : "default"}<br>
      Attempts: ${task.attempts}/${task.maxAttempts} · Created: ${escapeHtml(task.createdAt)}${task.startedAt ? `<br>Started: ${escapeHtml(task.startedAt)}` : ""}${task.finishedAt ? `<br>Finished: ${escapeHtml(task.finishedAt)}` : ""}</p>
      ${task.error ? `<p class="error-text">Error: ${escapeHtml(task.error.message)}</p>` : ""}`;
    $("taskResult").textContent = task.result?.text ? task.result.text : task.error ? `ERROR: ${task.error.message}` : "— (no result yet)";
    $("taskHistory").innerHTML = (task.history ?? []).map((h) => `<div class="ev">${escapeHtml(h.ts)} · <strong>${escapeHtml(h.type)}</strong> — ${escapeHtml(h.message)}</div>`).join("");
    const roots = await api(`/api/files/roots?taskId=${encodeURIComponent(task.id)}`).catch(() => null);
    if (roots) $("fileRoots").textContent = roots.roots.join(", ");
    renderProgress();
    renderTaskList();
  } catch (err) {
    toast(err.message, true);
  }
}

/* ---------------- SSE (ticket exchange; tokens never enter URLs) ---------------- */

let sseTicket = null;
let sseTicketExpiresAt = 0;
async function getSseTicket(force = false) {
  if (!force && sseTicket && Date.now() < sseTicketExpiresAt - 10000) return sseTicket;
  const issued = await api("/api/sse-ticket", { method: "POST", body: "{}" });
  sseTicket = issued.ticket;
  sseTicketExpiresAt = Date.now() + issued.expiresInSeconds * 1000;
  return sseTicket;
}

/**
 * Open an SSE stream that survives 5-minute ticket expiry. Returns a small
 * holder ({close(), readyState}) instead of the raw EventSource so ticket
 * refreshes can swap the underlying connection without callers losing the
 * handle (the old code created the replacement without an onerror handler,
 * leaving the stream permanently dead after the first expiry and forcing
 * polling-only updates). Every (re)connect resumes with `after=` set to the
 * highest sequence received on this stream, so the server only replays
 * events missed during the gap — never full history. `initialAfter` lets the
 * global stream skip history entirely on first connect (MAX_SAFE_INTEGER):
 * the notification baseline comes from the first task snapshot, and live
 * events after that are the only ones that may notify.
 */
async function openSse(path, onEvent, { initialAfter = 0 } = {}) {
  if (!authed()) return null;
  let ticket;
  try {
    ticket = await getSseTicket();
  } catch {
    return null; // polling refresh remains as fallback
  }
  let lastSeq = Number.isFinite(initialAfter) ? initialAfter : 0;
  let sawSeq = false;
  let closed = false;
  let current = null;
  function connect(tk) {
    if (closed) return;
    const sep = path.includes("?") ? "&" : "?";
    const es = new EventSource(`${path}${sep}ticket=${encodeURIComponent(tk)}&after=${lastSeq}`);
    current = es;
    es.onmessage = (ev) => {
      try {
        const s = JSON.parse(ev.data)?.seq;
        if (Number.isFinite(s)) {
          lastSeq = sawSeq ? Math.max(lastSeq, s) : s;
          sawSeq = true;
        }
      } catch { /* unparseable frame: the display handler ignores it too */ }
      onEvent(ev);
    };
    es.onerror = () => {
      // While CONNECTING the browser reconnects by itself (Last-Event-ID);
      // only a CLOSED stream (expired/invalid ticket) needs intervention.
      if (closed || es.readyState !== EventSource.CLOSED) return;
      getSseTicket(true)
        .then((fresh) => {
          if (closed) return;
          try { es.close(); } catch { /* already gone */ }
          connect(fresh);
        })
        .catch(() => {});
    };
  }
  connect(ticket);
  return {
    close() {
      closed = true;
      try { current?.close(); } catch { /* already closed */ }
    },
    get readyState() {
      return current ? current.readyState : EventSource.CLOSED;
    },
  };
}

function handleServerEvent(ev) {
  let event = null;
  try { event = JSON.parse(ev.data); } catch { return null; }
  if (event?.taskId) {
    // Title resolution is keyed strictly by the EVENT's taskId — the current
    // task record for that id first, then the title carried by the event
    // itself (task.created). Never the selected/focused task in the UI.
    const title = tasksById.get(event.taskId)?.title ?? event.data?.title;
    fireDesktopNotification(notifyTracker.handleEvent(event, title));
  }
  return event;
}

let taskEventSource = null;
let taskStreamGeneration = 0;
async function connectTaskEvents(taskId) {
  const generation = ++taskStreamGeneration;
  taskEventSource?.close();
  taskEventSource = null;
  // History replays into the Live events panel for display; the tracker
  // suppresses notifications for all of it (cursor/baseline/freshness).
  const source = await openSse(`/api/tasks/${encodeURIComponent(taskId)}/events`, (ev) => {
    const event = handleServerEvent(ev);
    if (event) {
      const div = document.createElement("div");
      div.className = "ev";
      div.textContent = `${event.ts} · ${event.type} ${event.data?.tool ? `(${event.data.tool})` : ""}`;
      $("taskEvents").prepend(div);
    }
    loadTasks();
    refreshTaskDetail();
  });
  // A rapid task switch (or panel close) superseded this connect while the
  // ticket fetch was in flight: dispose of the late stream instead of
  // leaking a second per-task subscription feeding the tracker.
  if (generation !== taskStreamGeneration) {
    source?.close();
    return;
  }
  taskEventSource = source;
}

async function connectGlobalEvents() {
  eventSource?.close();
  let debounce = null;
  // First connect of this page session skips server history entirely
  // (after=MAX_SAFE_INTEGER replays nothing): the notification baseline is
  // the first task snapshot, and only live events after it may notify.
  // Reconnects inside openSse resume from the last received sequence.
  eventSource = await openSse("/api/events", (ev) => {
    handleServerEvent(ev);
    clearTimeout(debounce);
    debounce = setTimeout(() => { loadTasks(); loadSessions(); }, 250);
  }, { initialAfter: Number.MAX_SAFE_INTEGER });
}

// Returning to a hidden tab must not burst stale notifications: one snapshot
// refresh re-syncs the UI while the tracker silently absorbs transitions
// that actually happened long ago. A stream that died while hidden (ticket
// expiry) is re-opened; openSse resumes it after the last received sequence.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !authed()) return;
  loadTasks().catch(() => {});
  if (eventSource && eventSource.readyState === EventSource.CLOSED) connectGlobalEvents();
});
window.addEventListener("pagehide", () => {
  try { notifyTracker.persist(); } catch { /* storage optional */ }
});

/* ---------------- files (in task detail) ---------------- */

async function loadTaskFiles() {
  if (!selectedTaskId) return;
  const p = $("filePathInput").value || ".";
  try {
    const result = await api(`/api/files/list?taskId=${encodeURIComponent(selectedTaskId)}&path=${encodeURIComponent(p)}`);
    $("fileList").innerHTML = "";
    for (const e of result.entries) {
      const div = document.createElement("div");
      div.className = "file-entry";
      div.textContent = `${e.name}${e.type === "directory" ? "/" : ""}${e.size !== null && e.size !== undefined ? ` (${e.size} B)` : ""}`;
      div.addEventListener("click", async () => {
        if (e.type === "directory") {
          $("filePathInput").value = e.name === ".." ? "." : `${p.replace(/[/\\]+$/, "")}/${e.name}`;
          loadTaskFiles();
        } else {
          try {
            const file = await api(`/api/files/read?taskId=${encodeURIComponent(selectedTaskId)}&path=${encodeURIComponent(`${p.replace(/[/\\]+$/, "")}/${e.name}`)}`);
            const pre = $("fileContent");
            pre.hidden = false;
            pre.textContent = file.encoding === "base64" ? `(binary, ${file.size} bytes, base64)\n${file.content.slice(0, 4000)}…` : file.content;
          } catch (err) { toast(err.message, true); }
        }
      });
      $("fileList").appendChild(div);
    }
  } catch (err) {
    $("fileList").textContent = err.message;
  }
}

/* ---------------- refresh loop ---------------- */

async function refreshAll() {
  await refreshHealth();
  if (!authed()) return;
  await Promise.all([loadTasks(), loadSessions()]);
  if (selectedTaskId) refreshTaskDetail();
}

function startPolling() {
  clearInterval(refreshTimer);
  refreshTimer = setInterval(refreshAll, 5000);
}

async function applyToken(t) {
  token = t.trim();
  if (token) localStorage.setItem("ajax_token", token);
  else localStorage.removeItem("ajax_token");
  $("tokenInput").value = token;
  if (!token) {
    // Manual token cleared: try the local server-side session again.
    sessionAuthed = false;
    await establishDashboardSession();
    reflectSessionUI();
  }
  tasksById = new Map();
  focusedTaskId = null;
  progressFocusId = null;
  sseTicket = null;
  eventSource?.close();
  connectGlobalEvents();
  detectRole().then(refreshAll);
}

$("tokenForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  await applyToken($("tokenInput").value);
  toast(token ? "Token saved — connected." : "Token cleared.");
});

/* ---------------- new task ---------------- */

function setNewTaskStatus(message, isError = false) {
  const el = $("newTaskStatus");
  el.textContent = message;
  el.className = isError ? "hint error-text" : "hint";
}

$("taskGoal")?.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    $("createTaskForm").requestSubmit();
  }
});

$("createTaskForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  let body;
  try {
    body = buildTaskPayload({
      goal: $("taskGoal").value,
      title: $("taskTitle").value,
      workspace: $("taskWorkspace").value,
      agent: $("taskAgent").value,
      modelId: $("taskModelId").value,
      providerId: $("taskModelProvider").value,
      maxAttempts: $("taskMaxAttempts").value,
      timeoutMin: $("taskTimeoutMin").value,
    });
  } catch (err) {
    setNewTaskStatus(err.message, true);
    toast(err.message, true);
    return;
  }

  const btn = $("createTaskBtn");
  btn.disabled = true;
  setNewTaskStatus("Submitting…");
  try {
    const { task } = await api("/api/tasks", { method: "POST", body: JSON.stringify(body) });
    setNewTaskStatus(`Accepted — “${task.title}” is ${task.status} (${task.id}).`);
    toast(`Task ${task.status}: ${task.id}`);
    e.target.reset();
    $("taskMaxAttempts").value = 3;
    $("taskTimeoutMin").value = 30;
    focusedTaskId = task.id;
    await loadTasks();
    selectTask(task.id);
  } catch (err) {
    setNewTaskStatus(err.message, true);
    toast(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

/* ---------------- sessions (console) ---------------- */

$("createSessionForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const { session } = await api("/api/sessions", {
      method: "POST",
      body: JSON.stringify({ title: $("sessionTitle").value.trim() || undefined, workspace: $("sessionWorkspace").value.trim() || undefined }),
    });
    toast(`Session created: ${session.id}`);
    selectSession(session.id);
    loadSessions();
  } catch (err) { toast(err.message, true); }
});

$("sessionPromptBtn").addEventListener("click", async () => {
  if (!selectedSessionId) return;
  try {
    await api(`/api/sessions/${encodeURIComponent(selectedSessionId)}/prompt`, { method: "POST", body: JSON.stringify({ text: $("sessionPromptText").value }) });
    toast("Prompt queued for session.");
    $("sessionPromptText").value = "";
  } catch (err) { toast(err.message, true); }
});

$("sessionInterruptBtn").addEventListener("click", async () => {
  if (!selectedSessionId) return;
  try {
    const r = await api(`/api/sessions/${encodeURIComponent(selectedSessionId)}/interrupt`, { method: "POST", body: "{}" });
    toast(`Interrupt requested (interrupted=${r.interrupted}).`);
  } catch (err) { toast(err.message, true); }
});

/* ---------------- task actions (detail) ---------------- */

$("followUpBtn").addEventListener("click", async () => {
  if (!selectedTaskId || !$("followUpText").value.trim()) return toast("Type a follow-up instruction first.", true);
  try {
    await api(`/api/tasks/${encodeURIComponent(selectedTaskId)}/instructions`, { method: "POST", body: JSON.stringify({ text: $("followUpText").value }) });
    $("followUpText").value = "";
    toast("Follow-up instruction queued.");
    loadTasks(); refreshTaskDetail();
  } catch (err) { toast(err.message, true); }
});

$("retryBtn").addEventListener("click", async () => {
  try { await api(`/api/tasks/${encodeURIComponent(selectedTaskId)}/retry`, { method: "POST", body: "{}" }); toast("Retry queued."); loadTasks(); refreshTaskDetail(); }
  catch (err) { toast(err.message, true); }
});

$("cancelBtn").addEventListener("click", async () => {
  try { await api(`/api/tasks/${encodeURIComponent(selectedTaskId)}/cancel`, { method: "POST", body: "{}" }); toast("Cancel requested."); loadTasks(); refreshTaskDetail(); }
  catch (err) { toast(err.message, true); }
});

$("interruptBtn").addEventListener("click", async () => {
  try { const r = await api(`/api/tasks/${encodeURIComponent(selectedTaskId)}/interrupt`, { method: "POST", body: "{}" }); toast(`Interrupted=${r.interrupted}`); }
  catch (err) { toast(err.message, true); }
});

$("deleteBtn").addEventListener("click", async () => {
  if (!confirm("Delete this task? (admin only)")) return;
  try {
    await api(`/api/tasks/${encodeURIComponent(selectedTaskId)}`, { method: "DELETE" });
    toast("Task deleted.");
    selectedTaskId = null;
    $("detailPanel").hidden = true;
    loadTasks();
  } catch (err) { toast(err.message, true); }
});

$("fileListBtn").addEventListener("click", loadTaskFiles);

/* ---------------- init ---------------- */

$("tokenInput").value = token;
refreshNotifyControl();
await establishDashboardSession();
reflectSessionUI();
renderProgress();
renderTaskList();
if (authed()) {
  connectGlobalEvents();
  detectRole();
}
refreshAll();
startPolling();
clockTimer = setInterval(tickProgress, 1000);
void clockTimer;
