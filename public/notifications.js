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
