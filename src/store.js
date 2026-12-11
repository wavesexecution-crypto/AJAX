import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { AjaxError, notFound } from "./errors.js";

const MAX_HISTORY = 200;
const KNOWN_STATUSES = new Set(["queued", "running", "succeeded", "failed", "cancelled"]);

function newTaskId(existing) {
  for (;;) {
    const id = `tsk_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;
    if (!existing.has(id)) return id;
  }
}

function nowIso() {
  return new Date().toISOString();
}

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function validIsoOrNull(v) {
  return typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null;
}

/** Deterministic JSON with sorted object keys (idempotency fingerprinting). */
function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (isPlainObject(v)) {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/**
 * The payload a task was created with, normalized exactly as create() stores
 * it. Reusing an idempotency key with a DIFFERENT payload is a conflict, not
 * a silent replay of an unrelated task.
 */
function payloadFingerprint(source) {
  return stableStringify({
    title: source.title ?? null,
    instruction: source.instruction ?? null,
    workspace: source.workspace ?? null,
    agent: source.agent ?? null,
    model: source.model ?? null,
    timeoutMs: source.timeoutMs ?? null,
    maxAttempts: source.maxAttempts ?? 3,
    metadata: source.metadata ?? null,
  });
}

/**
 * Defensively normalize one persisted task. Anything unusable gets safe
 * defaults rather than crashing the executor on the next dispatch (e.g. a
 * task with no prompts array). Entries without a usable string id are
 * dropped by the caller.
 */
function normalizeLoadedTask(task) {
  const ts = nowIso();
  const createdAt = validIsoOrNull(task.createdAt) ?? ts;
  const status = KNOWN_STATUSES.has(task.status) ? task.status : "failed";
  const instruction = typeof task.instruction === "string" ? task.instruction : "";
  let prompts = [];
  if (Array.isArray(task.prompts)) {
    prompts = task.prompts
      .filter((p) => isPlainObject(p) && typeof p.text === "string")
      .map((p) => ({
        kind: typeof p.kind === "string" && p.kind ? p.kind : "initial",
        text: p.text,
        at: validIsoOrNull(p.at) ?? createdAt,
      }));
  }
  if (prompts.length === 0 && instruction) {
    prompts = [{ kind: "initial", text: instruction, at: createdAt }];
  }
  const history = Array.isArray(task.history)
    ? task.history
        .filter((h) => isPlainObject(h))
        .map((h) => ({
          ts: validIsoOrNull(h.ts) ?? createdAt,
          type: typeof h.type === "string" && h.type ? h.type : "task.history",
          message: String(h.message ?? "").slice(0, 1000),
        }))
        .slice(-MAX_HISTORY)
    : [];
  const attempts = Number.isInteger(task.attempts) && task.attempts >= 0 ? task.attempts : 0;
  const maxAttempts =
    Number.isInteger(task.maxAttempts) && task.maxAttempts >= 1 ? task.maxAttempts : 3;
  return {
    id: task.id,
    title: typeof task.title === "string" && task.title ? task.title : "Untitled task",
    instruction,
    status,
    workspace: typeof task.workspace === "string" && task.workspace ? task.workspace : null,
    agent: typeof task.agent === "string" && task.agent ? task.agent : null,
    model: isPlainObject(task.model) ? task.model : null,
    sessionID: typeof task.sessionID === "string" && task.sessionID ? task.sessionID : null,
    attempts,
    maxAttempts,
    timeoutMs:
      typeof task.timeoutMs === "number" && Number.isFinite(task.timeoutMs) && task.timeoutMs > 0
        ? task.timeoutMs
        : null,
    nextAttemptAt: validIsoOrNull(task.nextAttemptAt),
    result: isPlainObject(task.result) ? task.result : null,
    error: isPlainObject(task.error)
      ? task.error
      : status === "failed" && task.status !== "failed"
        ? { code: "store_corrupt", message: "Task had an unknown persisted status", at: ts }
        : null,
    prompts,
    history,
    createdBy: isPlainObject(task.createdBy) ? task.createdBy : null,
    idempotencyKey:
      typeof task.idempotencyKey === "string" && task.idempotencyKey ? task.idempotencyKey : null,
    metadata: isPlainObject(task.metadata) ? task.metadata : null,
    createdAt,
    updatedAt: validIsoOrNull(task.updatedAt) ?? createdAt,
    startedAt: validIsoOrNull(task.startedAt),
    finishedAt: validIsoOrNull(task.finishedAt),
  };
}

/**
 * JSON-file task store. Pass filePath=null for an in-memory store (tests).
 * Writes are debounced and atomic (tmp file + fsync + rename). A failed
 * debounced write is logged, never thrown into the timer (which would crash
 * the process); the next mutation retries persisting the full state.
 */
export class TaskStore {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.tasks = new Map();
    this.byIdempotencyKey = new Map();
    this._writeTimer = null;
    this._load();
  }

  _backupCorrupt(reason) {
    const backup = `${this.filePath}.corrupt-${Date.now()}`;
    try {
      fs.renameSync(this.filePath, backup);
      console.error(`AJAX: task store was corrupt (${reason}); backed up to ${backup} and starting empty`);
    } catch (err) {
      console.error(
        `AJAX: task store was corrupt (${reason}) and could not be backed up (${String(err?.message ?? err).slice(0, 200)}); starting empty`
      );
    }
  }

  _load() {
    if (!this.filePath || !fs.existsSync(this.filePath)) return;
    let raw;
    try {
      raw = fs.readFileSync(this.filePath, "utf8");
    } catch (err) {
      console.error(`AJAX: task store could not be read (${String(err?.message ?? err).slice(0, 200)}); starting empty`);
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      this._backupCorrupt(err.message);
      return;
    }
    if (!isPlainObject(parsed) || (parsed.tasks !== undefined && !Array.isArray(parsed.tasks))) {
      this._backupCorrupt("unexpected store shape");
      return;
    }
    let skipped = 0;
    for (const entry of parsed.tasks ?? []) {
      if (!isPlainObject(entry) || typeof entry.id !== "string" || !entry.id) {
        skipped++;
        continue;
      }
      const task = normalizeLoadedTask(entry);
      this.tasks.set(task.id, task);
      if (task.idempotencyKey) this.byIdempotencyKey.set(task.idempotencyKey, task.id);
    }
    if (skipped > 0) {
      console.error(`AJAX: task store contained ${skipped} unusable entr${skipped === 1 ? "y" : "ies"}; skipped`);
    }
  }

  _schedulePersist() {
    if (!this.filePath) return;
    if (this._writeTimer) return;
    this._writeTimer = setTimeout(() => {
      this._writeTimer = null;
      try {
        this.flush();
      } catch (err) {
        // Persist failures (disk full, permissions) must not crash the
        // process from a timer. The next mutation re-schedules a full
        // write, so nothing is silently lost beyond this attempt.
        console.error(`AJAX: task store persist failed: ${String(err?.message ?? err).slice(0, 300)}`);
      }
    }, 25);
    this._writeTimer.unref?.();
  }

  flush() {
    if (this._writeTimer) {
      clearTimeout(this._writeTimer);
      this._writeTimer = null;
    }
    if (!this.filePath) return;
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp-${process.pid}`;
    const payload = JSON.stringify({ version: 1, tasks: [...this.tasks.values()] }, null, 2);
    let fd;
    try {
      fd = fs.openSync(tmp, "w");
      fs.writeFileSync(fd, payload, "utf8");
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      if (fd !== undefined) {
        try {
          fs.closeSync(fd);
        } catch {}
      }
      try {
        fs.unlinkSync(tmp);
      } catch {}
      throw err;
    }
    // Best-effort directory sync so the rename itself is durable. Some
    // platforms/filesystems refuse directory fsync; the rename has already
    // happened atomically either way.
    let dirFd;
    try {
      dirFd = fs.openSync(path.dirname(this.filePath), "r");
      fs.fsyncSync(dirFd);
    } catch {} finally {
      if (dirFd !== undefined) {
        try {
          fs.closeSync(dirFd);
        } catch {}
      }
    }
  }

  create(fields) {
    if (fields.idempotencyKey) {
      const existingId = this.byIdempotencyKey.get(fields.idempotencyKey);
      const existing = existingId ? this.tasks.get(existingId) : undefined;
      if (existing) {
        if (payloadFingerprint(existing) !== payloadFingerprint(fields)) {
          throw new AjaxError(
            409,
            "idempotency_conflict",
            "idempotencyKey was already used with a different task payload; refusing to return an unrelated task"
          );
        }
        return { task: existing, deduplicated: true };
      }
    }
    const ts = nowIso();
    const task = {
      id: newTaskId(this.tasks),
      title: fields.title,
      instruction: fields.instruction,
      status: "queued",
      workspace: fields.workspace ?? null,
      agent: fields.agent ?? null,
      model: fields.model ?? null,
      sessionID: null,
      attempts: 0,
      maxAttempts: fields.maxAttempts ?? 3,
      timeoutMs: fields.timeoutMs ?? null,
      nextAttemptAt: null,
      result: null,
      error: null,
      prompts: [{ kind: "initial", text: fields.instruction, at: ts }],
      history: [{ ts, type: "task.created", message: "Task created" }],
      createdBy: fields.createdBy ?? null,
      idempotencyKey: fields.idempotencyKey ?? null,
      metadata: fields.metadata ?? null,
      createdAt: ts,
      updatedAt: ts,
      startedAt: null,
      finishedAt: null,
    };
    this.tasks.set(task.id, task);
    if (task.idempotencyKey) this.byIdempotencyKey.set(task.idempotencyKey, task.id);
    this._schedulePersist();
    return { task, deduplicated: false };
  }

  get(id) {
    return this.tasks.get(id) ?? null;
  }

  require(id) {
    const task = this.tasks.get(id);
    if (!task) throw notFound("Task");
    return task;
  }

  findBySession(sessionID) {
    for (const task of this.tasks.values()) {
      if (task.sessionID === sessionID) return task;
    }
    return null;
  }

  list({ status = undefined, limit = 50, offset = 0 } = {}) {
    let all = [...this.tasks.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    if (status) all = all.filter((t) => t.status === status);
    const total = all.length;
    return { tasks: all.slice(offset, offset + limit), total };
  }

  /** Mutate a task atomically (in-process) and persist. Returns the task. */
  update(id, mutator) {
    const task = this.require(id);
    mutator(task);
    task.updatedAt = nowIso();
    this._schedulePersist();
    return task;
  }

  appendHistory(task, type, message) {
    task.history.push({ ts: nowIso(), type, message: String(message).slice(0, 1000) });
    if (task.history.length > MAX_HISTORY) task.history.splice(0, task.history.length - MAX_HISTORY);
  }

  remove(id) {
    const task = this.require(id);
    this.tasks.delete(id);
    if (task.idempotencyKey) this.byIdempotencyKey.delete(task.idempotencyKey);
    this._schedulePersist();
    return task;
  }

  /** Boot recovery: tasks that were running when AJAX stopped are re-queued. */
  recoverInterrupted() {
    const recovered = [];
    let dirty = false;
    for (const task of this.tasks.values()) {
      if (task.status === "running") {
        task.status = "queued";
        task.nextAttemptAt = null;
        this.appendHistory(task, "task.recovered", "AJAX restarted while task was running; re-queued (at-least-once)");
        task.updatedAt = nowIso();
        recovered.push(task);
        dirty = true;
      }
      if (task.status === "queued" && task.nextAttemptAt && !Number.isFinite(Date.parse(task.nextAttemptAt))) {
        // An unparseable retry time would strand the task forever.
        task.nextAttemptAt = null;
        dirty = true;
      } else if (task.status === "queued" && task.nextAttemptAt && Date.parse(task.nextAttemptAt) <= Date.now()) {
        task.nextAttemptAt = null;
      }
    }
    if (dirty) this._schedulePersist();
    return recovered;
  }
}
