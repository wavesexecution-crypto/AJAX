import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { notFound } from "./errors.js";

const MAX_HISTORY = 200;

function newTaskId(existing) {
  for (;;) {
    const id = `tsk_${Date.now().toString(36)}${randomBytes(6).toString("hex")}`;
    if (!existing.has(id)) return id;
  }
}

function nowIso() {
  return new Date().toISOString();
}

/**
 * JSON-file task store. Pass filePath=null for an in-memory store (tests).
 * Writes are debounced and atomic (tmp file + rename).
 */
export class TaskStore {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.tasks = new Map();
    this.byIdempotencyKey = new Map();
    this._writeTimer = null;
    this._load();
  }

  _load() {
    if (!this.filePath || !fs.existsSync(this.filePath)) return;
    const raw = fs.readFileSync(this.filePath, "utf8");
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      const backup = `${this.filePath}.corrupt-${Date.now()}`;
      fs.renameSync(this.filePath, backup);
      console.error(`AJAX: task store was corrupt (${err.message}); backed up to ${backup} and starting empty`);
      return;
    }
    for (const task of parsed.tasks ?? []) {
      this.tasks.set(task.id, task);
      if (task.idempotencyKey) this.byIdempotencyKey.set(task.idempotencyKey, task.id);
    }
  }

  _schedulePersist() {
    if (!this.filePath) return;
    if (this._writeTimer) return;
    this._writeTimer = setTimeout(() => {
      this._writeTimer = null;
      this.flush();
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
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, tasks: [...this.tasks.values()] }, null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
  }

  create(fields) {
    if (fields.idempotencyKey) {
      const existingId = this.byIdempotencyKey.get(fields.idempotencyKey);
      if (existingId && this.tasks.has(existingId)) {
        return { task: this.tasks.get(existingId), deduplicated: true };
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
    for (const task of this.tasks.values()) {
      if (task.status === "running") {
        task.status = "queued";
        task.nextAttemptAt = null;
        this.appendHistory(task, "task.recovered", "AJAX restarted while task was running; re-queued (at-least-once)");
        task.updatedAt = nowIso();
        recovered.push(task);
      }
      if (task.status === "queued" && task.nextAttemptAt && Date.parse(task.nextAttemptAt) <= Date.now()) {
        task.nextAttemptAt = null;
      }
    }
    if (recovered.length > 0) this._schedulePersist();
    return recovered;
  }
}
