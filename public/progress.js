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
