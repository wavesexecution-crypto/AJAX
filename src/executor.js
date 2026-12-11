import { AjaxError, conflict } from "./errors.js";
import { extractAssistantResult } from "./opencode-client.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Runs queued tasks against OpenCode: ensure session -> prompt -> wait ->
 * collect messages -> extract result. Auto-retries with backoff, supports
 * manual retry/cancel/follow-up instructions on the same session.
 */
export class TaskExecutor {
  constructor({ store, events, client, maxConcurrent = 2, defaultTimeoutMs = 1800000, retryBaseMs = 1000, defaultAgent = null, defaultModel = null }) {
    this.store = store;
    this.events = events;
    this.client = client;
    // Operator-configured fallbacks applied at session creation when a task
    // omits agent/model (explicit per-task values always win). Null = inherit
    // OpenCode's ambient default exactly as before.
    this.defaultAgent = defaultAgent ?? null;
    this.defaultModel = defaultModel ?? null;
    this.maxConcurrent = maxConcurrent;
    this.defaultTimeoutMs = defaultTimeoutMs;
    this.retryBaseMs = retryBaseMs;
    this.inFlight = new Set();
    this.runningCount = 0;
    this.started = false;
    this._retryTimer = null;
    this._bridge = null;
    this._sessionToTask = new Map();
  }

  start() {
    if (this.started) return;
    this.started = true;
    for (const task of this.store.list({ limit: 200 }).tasks) {
      if (task.sessionID) this._sessionToTask.set(task.sessionID, task.id);
    }
    if (typeof this.client.streamEvents === "function") {
      this._bridge = this.client.streamEvents((ev) => this._bridgeEvent(ev), {
        onError: () => {},
      });
    }
    this.pump();
  }

  stop() {
    this.started = false;
    this._bridge?.stop?.();
    this._bridge = null;
    if (this._retryTimer) clearTimeout(this._retryTimer);
    this._retryTimer = null;
  }

  _bridgeEvent(ev) {
    const type = ev?.type ?? ev?.event ?? null;
    const sessionID = ev?.data?.sessionID ?? ev?.sessionID ?? ev?.data?.sessionId ?? null;
    if (!type || !sessionID) return;
    const taskId = this._sessionToTask.get(sessionID) ?? this.store.findBySession(sessionID)?.id;
    if (!taskId) return;
    const tool = ev.data?.tool ?? ev.data?.name ?? ev.tool ?? undefined;
    this.events.emit(`opencode.${type}`, { opencodeType: type, ...(tool ? { tool: String(tool).slice(0, 128) } : {}) }, taskId);
  }

  enqueue(taskId) {
    this.pump();
  }

  _nextRunnable() {
    const now = Date.now();
    const queued = this.store
      .list({ status: "queued", limit: 200 })
      .tasks.slice()
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    return (
      queued.find(
        (t) => !this.inFlight.has(t.id) && (!t.nextAttemptAt || Date.parse(t.nextAttemptAt) <= now)
      ) ?? null
    );
  }

  pump() {
    if (!this.started) return;
    while (this.runningCount < this.maxConcurrent) {
      const task = this._nextRunnable();
      if (!task) break;
      this.runningCount++;
      this.inFlight.add(task.id);
      // _dispatch handles task-level failures itself; this catch only guards
      // against a store-level throw escaping as an unhandled rejection.
      void this._dispatch(task.id).catch(() => {}).finally(() => {
        this.runningCount--;
        this.inFlight.delete(task.id);
        this.pump();
      });
    }
    this._scheduleRetryTimer();
  }

  _scheduleRetryTimer() {
    if (this._retryTimer) {
      clearTimeout(this._retryTimer);
      this._retryTimer = null;
    }
    if (!this.started) return;
    const { tasks } = this.store.list({ status: "queued", limit: 200 });
    const future = tasks
      .map((t) => t.nextAttemptAt)
      .filter(Boolean)
      .map((t) => Date.parse(t))
      .filter((n) => Number.isFinite(n) && n > Date.now());
    if (future.length === 0) return;
    const delay = Math.min(...future) - Date.now();
    this._retryTimer = setTimeout(() => this.pump(), Math.max(delay, 0));
    this._retryTimer.unref?.();
  }

  /** Best-effort interrupt; never throws (callers are already failing/stale). */
  async _interruptQuietly(sessionID) {
    if (!sessionID) return;
    try {
      await this.client.interrupt(sessionID);
    } catch {}
  }

  /**
   * Interrupt a session that is still marked active in OpenCode BEFORE we
   * prompt it again. This is the stale-execution case: a previous attempt
   * timed out, or AJAX restarted (recoverInterrupted re-queues the task)
   * while OpenCode kept running the original prompt. Prompting a busy
   * session anyway could run the same instruction twice concurrently.
   * Re-prompting after the interrupt preserves at-least-once semantics.
   */
  async _interruptIfBusy(sessionID) {
    let active;
    try {
      active = await this.client.activeSessions();
    } catch {
      return;
    }
    if (isPlainObject(active) && sessionID in active) {
      await this._interruptQuietly(sessionID);
    }
  }

  async _ensureSession(task, remainingMs = undefined) {
    const timeoutOpts = remainingMs !== undefined ? { timeoutMs: Math.max(remainingMs, 1) } : {};
    let recreated = false;
    if (task.sessionID) {
      try {
        const existing = await this.client.getSession(task.sessionID, timeoutOpts);
        // A 200 with an empty/malformed payload is NOT proof the session
        // exists; only a matching id is. Anything else recreates below
        // rather than failing every attempt at the prompt step.
        if (existing?.id === task.sessionID) return task.sessionID;
        recreated = true;
      } catch (err) {
        if (err?.status !== 404) throw err;
        recreated = true;
        // session gone on the OpenCode side: recreate below
      }
    }
    const session = await this.client.createSession(
      {
        title: `AJAX ${task.id} ${task.title}`.slice(0, 200),
        workspace: task.workspace ?? undefined,
        agent: task.agent ?? this.defaultAgent ?? undefined,
        model: task.model ?? this.defaultModel ?? undefined,
      },
      timeoutOpts
    );
    this.store.update(task.id, (t) => {
      t.sessionID = session.id;
      if (recreated) {
        this.store.appendHistory(t, "task.session_recreated", "Previous OpenCode session was gone or invalid; created a new session (context reset)");
      }
    });
    this._sessionToTask.set(session.id, task.id);
    return session.id;
  }

  async _waitForCompletion(sessionID, deadline) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw this._timeoutError();
    try {
      await this.client.waitForIdle(sessionID, remaining);
      return;
    } catch (err) {
      if (err?.code === "task_timeout") throw err;
      // The wait endpoint is experimental: fall through to polling.
    }
    while (Date.now() < deadline) {
      let active = {};
      try {
        active = await this.client.activeSessions();
      } catch {
        // server hiccup: keep polling until the deadline
      }
      const busy = isPlainObject(active) && sessionID in active;
      if (!busy) return;
      await sleep(500);
    }
    throw this._timeoutError();
  }

  _timeoutError() {
    return new AjaxError(504, "task_timeout", "Task exceeded its timeout waiting for OpenCode to finish");
  }

  async _dispatch(taskId) {
    let task = this.store.get(taskId);
    if (!task || task.status !== "queued") return;
    const timeoutMs = task.timeoutMs ?? this.defaultTimeoutMs;
    const deadline = Date.now() + timeoutMs;
    const remainingMs = () => deadline - Date.now();
    const requireRemaining = () => {
      if (remainingMs() <= 0) throw this._timeoutError();
    };
    let sessionID = null;

    try {
      task = this.store.update(taskId, (t) => {
        t.status = "running";
        t.attempts += 1;
        t.startedAt = new Date().toISOString();
        t.finishedAt = null;
        t.error = null;
        t.nextAttemptAt = null;
        this.store.appendHistory(t, "task.running", `Attempt ${t.attempts} started`);
      });
      this.events.emit("task.running", { attempt: task.attempts }, taskId);

      sessionID = await this._ensureSession(task, remainingMs());
      if (this.store.get(taskId)?.status === "cancelled") return;
      requireRemaining();
      // Stale execution from a timed-out/crashed previous attempt may still
      // be running in this session; stop it before prompting again.
      await this._interruptIfBusy(sessionID);
      if (this.store.get(taskId)?.status === "cancelled") return;
      requireRemaining();

      const promptText = task.prompts[task.prompts.length - 1].text;
      // Anchor on the newest message id before prompting. Counting an
      // asc-limited page breaks once a session exceeds the page size:
      // asc pages return the OLDEST messages, so slice(count) loses the reply.
      const beforeLastId =
        (await this.client.listMessages(sessionID, { limit: 1, order: "desc", timeoutMs: Math.max(remainingMs(), 1) }))[0]?.id ?? null;
      // Never SEND work after the deadline: a prompt accepted late would be
      // re-sent by the retry path and executed twice.
      requireRemaining();
      const promptSentAt = Date.now();
      await this.client.prompt(sessionID, promptText, { timeoutMs: Math.max(remainingMs(), 1) });
      await this._waitForCompletion(sessionID, deadline);
      if (this.store.get(taskId)?.status === "cancelled") return;

      const recentDesc = await this.client.listMessages(sessionID, {
        limit: 200,
        order: "desc",
        timeoutMs: Math.max(remainingMs(), 1),
      });
      const recent = [...recentDesc].reverse();
      const anchorIdx = beforeLastId ? recent.findIndex((m) => m.id === beforeLastId) : -1;
      const fresh =
        anchorIdx >= 0
          ? recent.slice(anchorIdx + 1)
          : recent.filter((m) => (m.time?.created ?? 0) >= promptSentAt - 2000);
      const extracted = extractAssistantResult(fresh);
      if (!extracted.hasAssistant) {
        throw new AjaxError(502, "opencode_error", "OpenCode finished without an assistant reply");
      }
      if (extracted.errorMessage || extracted.finish === "error") {
        const detail = extracted.errorMessage ?? "OpenCode reported an error finish";
        const where =
          extracted.providerID || extracted.modelId
            ? `[${extracted.providerID ?? "?"}${extracted.modelId ? `/${extracted.modelId}` : ""}] `
            : "";
        throw new AjaxError(502, "opencode_error", `${where}${detail}`);
      }
      if (!extracted.text && extracted.tools.length === 0) {
        // An assistant message with neither text nor tool activity carries
        // no result; reporting it as success would silently drop the work.
        throw new AjaxError(502, "opencode_error", "OpenCode finished with an empty assistant reply (no text and no tool activity)");
      }

      const finishedAt = new Date().toISOString();
      let applied = false;
      this.store.update(taskId, (t) => {
        if (t.status !== "running") return;
        t.status = "succeeded";
        t.result = {
          text: extracted.text,
          tools: extracted.tools,
          finish: extracted.finish,
          messageId: extracted.messageId,
          modelId: extracted.modelId ?? null,
          providerID: extracted.providerID ?? null,
          finishedAt,
        };
        t.error = null;
        t.finishedAt = finishedAt;
        this.store.appendHistory(t, "task.succeeded", `Attempt ${t.attempts} succeeded`);
        applied = true;
      });
      // Only announce the transition we actually applied. If cancel() won
      // the race, the task stays cancelled and no success event is emitted.
      if (applied) {
        this.events.emit(
          "task.succeeded",
          { attempt: task.attempts, finish: extracted.finish, toolCount: extracted.tools.length, textLength: extracted.text.length },
          taskId
        );
      }
    } catch (err) {
      const current = this.store.get(taskId);
      if (!current || current.status === "cancelled") return;
      if (current.status !== "running") return;
      // A timed-out attempt may still be executing in OpenCode. Interrupt it
      // before any retry re-prompts the same session, so the instruction is
      // never running twice concurrently.
      if (err?.code === "task_timeout" && sessionID) {
        await this._interruptQuietly(sessionID);
        if (this.store.get(taskId)?.status !== "running") return;
      }
      const message = String(err?.message ?? err).slice(0, 1000);
      const code = typeof err?.code === "string" && err.code ? err.code : "internal_error";
      const status = Number.isInteger(err?.status) ? err.status : null;
      const error = { code, status, message, at: new Date().toISOString() };
      if (current.attempts < current.maxAttempts) {
        const backoff = Math.min(this.retryBaseMs * 2 ** (current.attempts - 1), 30000);
        const nextAttemptAt = new Date(Date.now() + backoff).toISOString();
        let applied = false;
        this.store.update(taskId, (t) => {
          if (t.status !== "running") return;
          t.status = "queued";
          t.error = error;
          t.nextAttemptAt = nextAttemptAt;
          this.store.appendHistory(t, "task.retry_scheduled", `Attempt ${t.attempts} failed (${message}); retry at ${nextAttemptAt}`);
          applied = true;
        });
        if (applied) {
          this.events.emit("task.retry_scheduled", { attempt: current.attempts, nextAttemptAt, error: message, code }, taskId);
        }
      } else {
        const finishedAt = new Date().toISOString();
        let applied = false;
        this.store.update(taskId, (t) => {
          if (t.status !== "running") return;
          t.status = "failed";
          t.error = { ...error, at: finishedAt };
          t.result = null;
          t.finishedAt = finishedAt;
          this.store.appendHistory(t, "task.failed", `Attempt ${t.attempts} failed: ${message}`);
          applied = true;
        });
        if (applied) {
          this.events.emit("task.failed", { attempt: current.attempts, error: message, code }, taskId);
        }
      }
    }
  }

  retry(taskId) {
    const task = this.store.require(taskId);
    if (task.status === "queued" || task.status === "running") {
      throw conflict(`Task is ${task.status} and cannot be retried now`);
    }
    this.store.update(taskId, (t) => {
      t.status = "queued";
      // A manual retry is a fresh attempt budget (like a follow-up
      // instruction). Without the reset, retrying a task that exhausted
      // maxAttempts would fail terminally after a single new attempt.
      t.attempts = 0;
      t.error = null;
      t.result = null;
      t.finishedAt = null;
      t.nextAttemptAt = null;
      this.store.appendHistory(t, "task.retry", "Manual retry requested; last prompt will be re-sent");
    });
    this.events.emit("task.retry", {}, taskId);
    this.enqueue(taskId);
    return this.store.get(taskId);
  }

  async cancel(taskId) {
    const task = this.store.require(taskId);
    if (task.status === "succeeded" || task.status === "failed") {
      throw conflict(`Task is already ${task.status}`);
    }
    if (task.status === "cancelled") return task;
    const wasRunning = task.status === "running";
    this.store.update(taskId, (t) => {
      t.status = "cancelled";
      t.finishedAt = new Date().toISOString();
      t.nextAttemptAt = null;
      this.store.appendHistory(t, "task.cancelled", wasRunning ? "Cancelled while running" : "Cancelled while queued");
    });
    this.events.emit("task.cancelled", { wasRunning }, taskId);
    if (wasRunning && task.sessionID) {
      try {
        await this.client.interrupt(task.sessionID);
      } catch {
        // Best effort: the task is already marked cancelled locally and the
        // executor will not report a later result for it. Record that the
        // remote interrupt itself failed so the divergence is visible.
        try {
          this.store.update(taskId, (t) => {
            this.store.appendHistory(t, "task.cancel_interrupt_failed", "Interrupting the OpenCode session failed; task remains cancelled locally");
          });
        } catch {}
      }
    }
    return this.store.get(taskId);
  }

  /** Send a follow-up instruction on the same OpenCode session (ChatGPT loop step). */
  sendInstruction(taskId, text) {
    const task = this.store.require(taskId);
    if (task.status === "queued" || task.status === "running") {
      throw conflict(`Task is ${task.status}; wait for it to finish before sending the next instruction`);
    }
    this.store.update(taskId, (t) => {
      t.prompts.push({ kind: "followup", text, at: new Date().toISOString() });
      t.status = "queued";
      t.attempts = 0;
      t.result = null;
      t.error = null;
      t.finishedAt = null;
      t.nextAttemptAt = null;
      this.store.appendHistory(t, "task.instruction", "Follow-up instruction received");
    });
    this.events.emit("task.instruction", { textLength: text.length }, taskId);
    this.enqueue(taskId);
    return this.store.get(taskId);
  }

  async interrupt(taskId) {
    const task = this.store.require(taskId);
    if (!task.sessionID) throw conflict("Task has no OpenCode session to interrupt");
    return this.client.interrupt(task.sessionID);
  }

  /** Resolve once no dispatch is in flight (bounded); used on shutdown. */
  async whenIdle(timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (this.inFlight.size > 0 && Date.now() < deadline) {
      await sleep(10);
    }
    return this.inFlight.size === 0;
  }

  /** Test/smoke helper: poll until the task leaves queued/running. */
  async whenSettled(taskId, timeoutMs = 60000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const task = this.store.get(taskId);
      if (!task) throw new AjaxError(404, "not_found", "Task not found");
      if (!["queued", "running"].includes(task.status)) return task;
      await sleep(10);
    }
    throw this._timeoutError();
  }
}
