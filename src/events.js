/** In-process event bus with sequenced history for SSE replay (Last-Event-ID). */
export class EventBus {
  constructor({ capacity = 1000 } = {}) {
    this.capacity = capacity;
    this.seq = 0;
    this.history = [];
    this.subscribers = new Set();
  }

  emit(type, data = {}, taskId = undefined) {
    const event = { seq: ++this.seq, ts: new Date().toISOString(), type, taskId: taskId ?? data.taskId ?? null, data };
    this.history.push(event);
    if (this.history.length > this.capacity) this.history.splice(0, this.history.length - this.capacity);
    for (const sub of this.subscribers) {
      try {
        if (!sub.taskId || sub.taskId === event.taskId) sub.onEvent(event);
      } catch {
        // a broken subscriber must not break emission
      }
    }
    return event;
  }

  /** Events with seq > afterSeq, optionally filtered to one task. */
  replay(afterSeq = 0, taskId = undefined) {
    return this.history.filter((e) => e.seq > afterSeq && (!taskId || e.taskId === taskId));
  }

  subscribe(onEvent, { taskId } = {}) {
    const sub = { onEvent, taskId };
    this.subscribers.add(sub);
    return () => this.subscribers.delete(sub);
  }
}
