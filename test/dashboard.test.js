import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  completedDurations,
  estimateFromDurations,
  estimateTaskProgress,
  formatDuration,
  taskDurationMs,
} from "../public/progress.js";
import { NotificationTracker, kindForEventType, notificationKey } from "../public/notifications.js";
import { buildTaskPayload, deriveTitle } from "../public/task-form.js";
import { makeServer, api, waitFor, TOKENS } from "../test-support/helpers.js";

const iso = (ms) => new Date(ms).toISOString();
const NOW = Date.parse("2026-12-11T12:00:00.000Z");

function succeededTask(id, durationMs, finishedAtMs = NOW) {
  return {
    id,
    title: `task ${id}`,
    status: "succeeded",
    createdAt: iso(finishedAtMs - durationMs - 5000),
    startedAt: iso(finishedAtMs - durationMs),
    finishedAt: iso(finishedAtMs),
  };
}

/* ---------------- progress / ETA ---------------- */

test("progress: no completed tasks -> estimating, indeterminate, no invented ETA", () => {
  const running = { id: "r1", title: "Running", status: "running", createdAt: iso(NOW - 120000), startedAt: iso(NOW - 60000) };
  const est = estimateTaskProgress(running, [running], NOW);
  assert.equal(est.mode, "running-estimating");
  assert.equal(est.percent, null);
  assert.equal(est.etaMs, null);
  assert.equal(est.elapsedMs, 60000);
  assert.equal(est.estimate.confidence, "none");
  assert.equal(est.estimate.samples, 0);
});

test("progress: ETA from median of completed durations with p25-p75 range", () => {
  const samples = [60000, 120000, 180000, 240000, 300000].map((d, i) => succeededTask(`s${i}`, d));
  const running = { id: "r1", title: "Running", status: "running", createdAt: iso(NOW - 120000), startedAt: iso(NOW - 60000) };
  const est = estimateTaskProgress(running, [...samples, running], NOW);
  assert.equal(est.mode, "running-estimated");
  assert.equal(est.estimate.samples, 5);
  assert.equal(est.estimate.totalMs, 180000);
  assert.equal(est.estimate.lowMs, 120000);
  assert.equal(est.estimate.highMs, 240000);
  assert.equal(est.elapsedMs, 60000);
  assert.equal(est.percent, 33);
  assert.equal(est.remainingMs, 120000);
  assert.equal(est.remainingLowMs, 60000);
  assert.equal(est.remainingHighMs, 180000);
  assert.equal(est.etaMs, NOW + 120000);
  assert.equal(est.overdue, false);
});

test("progress: 1-2 samples widen the range and report low confidence", () => {
  const one = estimateFromDurations([120000]);
  assert.deepEqual(one, { samples: 1, totalMs: 120000, lowMs: 60000, highMs: 240000, confidence: "low" });
  const two = estimateFromDurations([240000, 60000]);
  assert.equal(two.samples, 2);
  assert.equal(two.totalMs, 150000);
  assert.equal(two.lowMs, 75000);
  assert.equal(two.highMs, 300000);
});

test("progress: elapsed beyond the estimate range is flagged overdue and capped at 95%", () => {
  const samples = [60000, 120000, 180000, 240000, 300000].map((d, i) => succeededTask(`s${i}`, d));
  const running = { id: "r1", title: "Slow", status: "running", createdAt: iso(NOW - 400000), startedAt: iso(NOW - 300000) };
  const est = estimateTaskProgress(running, [...samples, running], NOW);
  assert.equal(est.overdue, true);
  assert.equal(est.percent, 95);
  assert.equal(est.remainingMs, 0);
  assert.equal(est.remainingHighMs, 0);
});

test("progress: queued waits at 0%, terminal is 100%, invalid durations are ignored", () => {
  const queued = { id: "q1", title: "Q", status: "queued", createdAt: iso(NOW - 90000), startedAt: null };
  const q = estimateTaskProgress(queued, [queued, succeededTask("s1", 60000)], NOW);
  assert.equal(q.mode, "queued");
  assert.equal(q.percent, 0);
  assert.equal(q.waitingMs, 90000);

  const done = succeededTask("d1", 45000);
  const d = estimateTaskProgress(done, [done], NOW);
  assert.equal(d.mode, "done");
  assert.equal(d.percent, 100);
  assert.equal(d.elapsedMs, 45000);

  assert.equal(taskDurationMs({ startedAt: iso(NOW), finishedAt: iso(NOW - 1000) }), null);
  assert.equal(taskDurationMs({ startedAt: null, finishedAt: iso(NOW) }), null);
  assert.deepEqual(completedDurations([done, { ...done, id: "x", status: "failed" }]), [45000]);
});

test("progress: formatDuration is compact and safe", () => {
  assert.equal(formatDuration(0), "0s");
  assert.equal(formatDuration(45000), "45s");
  assert.equal(formatDuration(90000), "1m 30s");
  assert.equal(formatDuration(600000), "10m");
  assert.equal(formatDuration(3900000), "1h 5m");
  assert.equal(formatDuration(null), "—");
  assert.equal(formatDuration(-5), "—");
});

/* ---------------- notifications ---------------- */

function trackerAt(ms = NOW) {
  return new NotificationTracker({ now: () => ms });
}
function ev(seq, type, taskId, atMs = NOW, data = {}) {
  return { seq, ts: iso(atMs), type, taskId, data };
}

test("notifications: created+running collapse to one started notification; replays dedupe", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  const first = tracker.handleEvent(ev(1, "task.created", "t1", NOW, { title: "Ship it" }), "Ship it");
  assert.equal(first.kind, "started");
  assert.equal(first.body, "Ship it");
  assert.match(first.heading, /task started/);
  assert.equal(tracker.handleEvent(ev(2, "task.running", "t1"), "Ship it"), null, "running after created must not re-notify");
  assert.equal(tracker.handleEvent(ev(1, "task.created", "t1", NOW, { title: "Ship it" }), "Ship it"), null, "exact seq replay");
  const done = tracker.handleEvent(ev(3, "task.succeeded", "t1"), "Ship it");
  assert.equal(done.kind, "completed");
  assert.equal(
    tracker.handleEvent(ev(99, "task.succeeded", "t1"), "Ship it"),
    null,
    "terminal kind dedupes even on a fresh seq (SSE+poll double delivery)",
  );
});

test("notifications: failed/cancelled notify once; retry_scheduled once per attempt", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  assert.equal(tracker.handleEvent(ev(1, "task.failed", "t1"), "A")?.kind, "failed");
  assert.equal(tracker.handleEvent(ev(2, "task.failed", "t1"), "A"), null);
  assert.equal(tracker.handleEvent(ev(3, "task.cancelled", "t2"), "B")?.kind, "cancelled");

  const r1 = tracker.handleEvent(ev(4, "task.retry_scheduled", "t3", NOW, { attempt: 1 }), "C");
  assert.equal(r1.kind, "retry_scheduled");
  assert.equal(r1.key, notificationKey("t3", "retry_scheduled", { attempt: 1 }));
  assert.equal(tracker.handleEvent(ev(5, "task.retry_scheduled", "t3", NOW, { attempt: 1 }), "C"), null);
  assert.equal(tracker.handleEvent(ev(6, "task.retry_scheduled", "t3", NOW, { attempt: 2 }), "C")?.kind, "retry_scheduled");
});

test("notifications: opencode tool events and pre-load replay never notify", () => {
  const tracker = trackerAt();
  assert.equal(kindForEventType("opencode.session.tool.called"), null);
  assert.equal(tracker.handleEvent(ev(1, "opencode.session.tool.called", "t1"), "A"), null);
  const historicalBeforeBaseline = tracker.handleEvent(ev(2, "task.succeeded", "t1", NOW - 3600000), "A");
  assert.equal(historicalBeforeBaseline, null, "events before the baseline snapshot never notify");
  tracker.establishBaseline([]);
  const historical = tracker.handleEvent(ev(3, "task.succeeded", "t1", NOW - 3600000), "A");
  assert.equal(historical, null, "SSE replay of events from before page load must stay silent");
});

test("notifications: polling baseline is silent and pre-existing tasks stay silent this session", () => {
  const tracker = trackerAt();
  const seed = [
    { id: "old", title: "Old", status: "succeeded" },
    { id: "live", title: "Live", status: "running" },
    { id: "next", title: "Next", status: "queued" },
  ];
  assert.deepEqual(tracker.observeTasks(seed), [], "first snapshot only establishes the baseline");

  // Tasks that already existed when the page connected never notify this
  // session — including a completion that happens after connecting.
  const after = tracker.observeTasks([
    { id: "old", title: "Old", status: "succeeded" },
    { id: "live", title: "Live", status: "succeeded" },
    { id: "next", title: "Next", status: "running" },
  ]);
  assert.deepEqual(after, [], "baseline tasks (already running/queued at connect) must not notify");

  // The SSE copy of the same completion must not fire a second time either.
  assert.equal(tracker.handleEvent(ev(10, "task.succeeded", "live"), "Live"), null);
  assert.deepEqual(
    tracker.observeTasks([{ id: "live", title: "Live", status: "succeeded" }]),
    [],
  );
});

test("notifications: initial load — no history, no baseline-task notifications; only strictly-newer events fire", () => {
  const tracker = trackerAt();
  // SSE history replay arriving before the baseline snapshot: always silent.
  assert.equal(tracker.handleEvent(ev(1, "task.created", "old1", NOW - 7200000, { title: "Old" }), "Old"), null);
  assert.equal(tracker.handleEvent(ev(2, "task.succeeded", "old1", NOW - 3600000), "Old"), null);

  tracker.establishBaseline([
    { id: "old1", title: "Old", status: "succeeded", createdAt: iso(NOW - 7200000) },
    { id: "run1", title: "Was running", status: "running", createdAt: iso(NOW - 3600000), startedAt: iso(NOW - 3500000) },
  ]);

  // Replayed history after baseline: silent (stale + baseline-excluded).
  assert.equal(tracker.handleEvent(ev(2, "task.succeeded", "old1", NOW - 3600000), "Old"), null);
  assert.equal(tracker.handleEvent(ev(3, "task.succeeded", "old1", NOW), "Old"), null, "re-emitted old transition stays silent");
  // A task already running before connect completes after connect: silent.
  assert.equal(tracker.handleEvent(ev(4, "task.succeeded", "run1", NOW), "Was running"), null);
  assert.deepEqual(
    tracker.observeTasks([{ id: "run1", title: "Was running", status: "succeeded", finishedAt: iso(NOW) }]),
    [],
  );

  // A genuinely new task created after the baseline notifies normally.
  const fresh = tracker.handleEvent(ev(5, "task.created", "new1", NOW, { title: "Fresh" }), "Fresh");
  assert.equal(fresh?.kind, "started");
  assert.equal(fresh?.taskId, "new1");
});

test("notifications: SSE reconnect replay dedupes by sequence; stale missed events stay silent", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  assert.equal(tracker.handleEvent(ev(10, "task.created", "t1", NOW, { title: "One" }), "One")?.kind, "started");
  // Reconnect replays the same sequence range: already-seen seqs are silent.
  assert.equal(tracker.handleEvent(ev(10, "task.created", "t1", NOW, { title: "One" }), "One"), null, "replayed seq");
  assert.equal(tracker.handleEvent(ev(11, "task.running", "t1", NOW), "One"), null, "started already notified this cycle");
  // An event missed during a long disconnect arrives late with an old ts:
  // replaying it must not pop a desktop notification now.
  assert.equal(tracker.handleEvent(ev(12, "task.succeeded", "t1", NOW - 3600000), "One"), null, "stale missed event");
  // Live events after reconnect still notify.
  assert.equal(tracker.handleEvent(ev(13, "task.created", "t2", NOW, { title: "Two" }), "Two")?.kind, "started");
});

test("notifications: polling and SSE share dedupe in both orders", () => {
  // Polling first, then the SSE copy of the same transition.
  const pollFirst = trackerAt();
  pollFirst.establishBaseline([]);
  const seen = pollFirst.observeTasks([{ id: "p1", title: "P1", status: "running", createdAt: iso(NOW - 1000), startedAt: iso(NOW - 500) }]);
  assert.deepEqual(seen.map((n) => `${n.taskId}:${n.kind}`), ["p1:started"]);
  assert.equal(pollFirst.handleEvent(ev(20, "task.running", "p1", NOW), "P1"), null, "SSE copy deduped against polling");
  const donePoll = pollFirst.observeTasks([{ id: "p1", title: "P1", status: "succeeded", finishedAt: iso(NOW) }]);
  assert.deepEqual(donePoll.map((n) => `${n.taskId}:${n.kind}`), ["p1:completed"]);
  assert.equal(pollFirst.handleEvent(ev(21, "task.succeeded", "p1", NOW), "P1"), null);

  // SSE first, then the polling transition.
  const sseFirst = trackerAt();
  sseFirst.establishBaseline([]);
  assert.equal(sseFirst.handleEvent(ev(1, "task.created", "s1", NOW, { title: "S1" }), "S1")?.kind, "started");
  assert.deepEqual(
    sseFirst.observeTasks([{ id: "s1", title: "S1", status: "running", createdAt: iso(NOW - 1000), startedAt: iso(NOW - 500) }]),
    [],
    "polling must not re-notify what SSE already delivered",
  );
  assert.equal(sseFirst.handleEvent(ev(2, "task.succeeded", "s1", NOW), "S1")?.kind, "completed");
  assert.deepEqual(sseFirst.observeTasks([{ id: "s1", title: "S1", status: "succeeded", finishedAt: iso(NOW) }]), []);
});

test("notifications: exact task-to-notification mapping under interleaved tasks", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([{ id: "base", title: "Baseline task", status: "running" }]);
  const seen = [];
  const push = (n) => { if (n) seen.push([n.taskId, n.kind, n.body]); };

  push(tracker.handleEvent(ev(1, "task.created", "t1", NOW, { title: "Alpha" }), "Alpha"));
  push(tracker.handleEvent(ev(2, "task.created", "t2", NOW, { title: "Beta" }), "Beta"));
  // Caller title unknown (task not polled yet): tracker must resolve each
  // event's title from THAT event's taskId record, never another task's.
  push(tracker.handleEvent(ev(3, "task.succeeded", "t1", NOW), undefined));
  push(tracker.handleEvent(ev(4, "task.failed", "t2", NOW), undefined));
  push(tracker.handleEvent(ev(5, "task.succeeded", "base", NOW), "Baseline task"));

  assert.deepEqual(seen, [
    ["t1", "started", "Alpha"],
    ["t2", "started", "Beta"],
    ["t1", "completed", "Alpha"],
    ["t2", "failed", "Beta"],
  ]);
});

test("notifications: irrelevant events never notify (tool/session chatter, generic, malformed)", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  const irrelevant = [
    "opencode.session.tool.called",
    "opencode.session.tool.success",
    "opencode.session.usage.updated",
    "opencode.session.idle",
    "opencode.session.text.delta",
    "task.deleted",
    "task.recovered",
    "some.generic.message",
    "ping",
  ];
  let seq = 0;
  for (const type of irrelevant) {
    assert.equal(kindForEventType(type), null, type);
    assert.equal(tracker.handleEvent(ev(++seq, type, "t1", NOW), "T"), null, type);
  }
  assert.equal(tracker.handleEvent({ seq: ++seq, ts: iso(NOW), type: "task.succeeded", data: {} }, "T"), null, "missing taskId");
  assert.equal(tracker.handleEvent({ seq: ++seq, ts: iso(NOW), taskId: "t1", data: {} }, "T"), null, "missing type");
  assert.equal(tracker.handleEvent(null, "T"), null);
  // Cycle-reset signals themselves never notify.
  assert.equal(tracker.handleEvent(ev(++seq, "task.instruction", "t1", NOW), "T"), null);
  assert.equal(tracker.handleEvent(ev(++seq, "task.retry", "t1", NOW), "T"), null);
});

test("notifications: new task created after baseline gets its actual lifecycle (dashboard path)", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  // Dashboard submission first appears in polling as queued: no fake news.
  assert.deepEqual(
    tracker.observeTasks([{ id: "dash1", title: "Dash task", status: "queued", createdAt: iso(NOW - 1000) }]),
    [],
  );
  // Actual subsequent transitions notify, exactly once each.
  assert.deepEqual(
    tracker.observeTasks([{ id: "dash1", title: "Dash task", status: "running", createdAt: iso(NOW - 1000), startedAt: iso(NOW - 500) }]).map((n) => `${n.taskId}:${n.kind}:${n.body}`),
    ["dash1:started:Dash task"],
  );
  assert.deepEqual(
    tracker.observeTasks([{ id: "dash1", title: "Dash task", status: "succeeded", createdAt: iso(NOW - 1000), finishedAt: iso(NOW) }]).map((n) => `${n.taskId}:${n.kind}`),
    ["dash1:completed"],
  );
  assert.deepEqual(tracker.observeTasks([{ id: "dash1", title: "Dash task", status: "succeeded", finishedAt: iso(NOW) }]), []);
  assert.equal(tracker.handleEvent(ev(7, "task.succeeded", "dash1", NOW), "Dash task"), null, "SSE copy of polling-notified completion");
});

test("notifications: manual retry / follow-up starts a new cycle that notifies again", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  assert.equal(tracker.handleEvent(ev(1, "task.created", "t1", NOW, { title: "Cycle" }), "Cycle")?.kind, "started");
  assert.equal(tracker.handleEvent(ev(2, "task.failed", "t1", NOW), "Cycle")?.kind, "failed");
  assert.equal(tracker.handleEvent(ev(3, "task.instruction", "t1", NOW), "Cycle"), null, "follow-up itself never notifies");
  assert.equal(tracker.handleEvent(ev(4, "task.running", "t1", NOW), "Cycle")?.kind, "started", "new cycle started notifies");
  assert.equal(tracker.handleEvent(ev(5, "task.succeeded", "t1", NOW), "Cycle")?.kind, "completed", "new cycle completion notifies");

  // Same via polling only, for a task that was baseline-failed.
  const poll = trackerAt();
  poll.observeTasks([{ id: "x", title: "X", status: "failed", finishedAt: iso(NOW - 10000) }]);
  assert.deepEqual(poll.observeTasks([{ id: "x", title: "X", status: "queued" }]), [], "retry re-queue itself is silent");
  assert.deepEqual(
    poll.observeTasks([{ id: "x", title: "X", status: "running", startedAt: iso(NOW) }]).map((n) => n.kind),
    ["started"],
  );
});

test("notifications: polling first-appearance distinguishes pre-existing from genuinely new tasks", () => {
  const tracker = trackerAt();
  assert.deepEqual(tracker.observeTasks([]), [], "empty baseline snapshot");
  // Existed long before connect but was outside the snapshot windows:
  // first polling appearance must be silent, not a fake "completed" pop.
  assert.deepEqual(
    tracker.observeTasks([
      { id: "hidden-old", title: "Hidden old", status: "succeeded", createdAt: iso(NOW - 86400000), finishedAt: iso(NOW - 3600000) },
    ]),
    [],
  );
  // Genuinely created after the baseline, first seen already running.
  assert.deepEqual(
    tracker.observeTasks([
      { id: "brand-new", title: "Brand new", status: "running", createdAt: iso(NOW - 1000), startedAt: iso(NOW - 500) },
    ]).map((n) => `${n.taskId}:${n.kind}`),
    ["brand-new:started"],
  );
});

test("notifications: stale polling transitions (hidden tab / late catch-up) never burst", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  assert.deepEqual(
    tracker.observeTasks([{ id: "t1", title: "Slow", status: "running", createdAt: iso(NOW - 1000), startedAt: iso(NOW - 500) }]).map((n) => n.kind),
    ["started"],
  );
  // Completion actually happened an hour ago; a catch-up poll now must not
  // present it as happening now.
  assert.deepEqual(
    tracker.observeTasks([{ id: "t1", title: "Slow", status: "succeeded", createdAt: iso(NOW - 1000), finishedAt: iso(NOW - 3600000) }]),
    [],
  );
});

test("notifications: polling running->queued is retry_scheduled and shares the SSE attempt key", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  assert.equal(tracker.handleEvent(ev(1, "task.created", "t1", NOW, { title: "Flaky" }), "Flaky")?.kind, "started");
  const retry = tracker.handleEvent(ev(2, "task.retry_scheduled", "t1", NOW, { attempt: 1 }), "Flaky");
  assert.equal(retry?.key, notificationKey("t1", "retry_scheduled", { attempt: 1 }));
  assert.deepEqual(
    tracker.observeTasks([{ id: "t1", title: "Flaky", status: "queued", attempts: 1, createdAt: iso(NOW - 1000), updatedAt: iso(NOW) }]),
    [],
    "polling retry detection must dedupe against the SSE notification",
  );
  // Next attempt genuinely retries and notifies once more.
  assert.equal(tracker.handleEvent(ev(3, "task.retry_scheduled", "t1", NOW, { attempt: 2 }), "Flaky")?.kind, "retry_scheduled");
});

test("notifications: duplicate rows for one task in a single poll collapse by task id", () => {
  const tracker = trackerAt();
  tracker.establishBaseline([]);
  // Same task twice in one combined poll (status flipped between the five
  // list fetches): last row wins, exactly like the UI Map — no double fire.
  const out = tracker.observeTasks([
    { id: "dup", title: "Dup", status: "running", createdAt: iso(NOW - 1000), startedAt: iso(NOW - 500) },
    { id: "dup", title: "Dup", status: "queued", createdAt: iso(NOW - 1000) },
  ]);
  assert.deepEqual(out, []);
  assert.deepEqual(
    tracker.observeTasks([{ id: "dup", title: "Dup", status: "succeeded", createdAt: iso(NOW - 1000), finishedAt: iso(NOW) }]).map((n) => `${n.taskId}:${n.kind}`),
    ["dup:completed"],
  );
});

test("notifications: persisted cursor/keys survive reload; server sequence reset is detected", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const first = new NotificationTracker({ now: () => NOW, storage });
  first.establishBaseline([]);
  assert.equal(first.handleEvent(ev(50, "task.created", "t1", NOW, { title: "Persisted" }), "Persisted")?.kind, "started");

  // Reload: same event replayed must not re-notify (persisted keys/cursor),
  // while the next genuine transition still fires.
  const reloaded = new NotificationTracker({ now: () => NOW, storage });
  reloaded.establishBaseline([]);
  assert.equal(reloaded.handleEvent(ev(50, "task.created", "t1", NOW, { title: "Persisted" }), "Persisted"), null);
  assert.equal(reloaded.handleEvent(ev(51, "task.succeeded", "t1", NOW), "Persisted")?.kind, "completed");

  // Server restarted (sequence back to small numbers) while cursor persisted
  // at 51: a fresh low-seq event is a new lifetime, not a replay to suppress.
  const afterRestart = new NotificationTracker({ now: () => NOW, storage });
  afterRestart.establishBaseline([]);
  assert.equal(
    afterRestart.handleEvent(ev(3, "task.created", "t9", NOW, { title: "After restart" }), "After restart")?.kind,
    "started",
  );
});

/* ---------------- new-task submission payload ---------------- */

test("task-form: goal becomes instruction, title derives from first line, options pass through", () => {
  const payload = buildTaskPayload({
    goal: "Fix the auth tests\n\nThey fail on token refresh.",
    workspace: " D:\\AJAX ",
    agent: "",
    modelId: "",
    providerId: "",
    maxAttempts: "3",
    timeoutMin: "15",
  });
  assert.deepEqual(payload, {
    title: "Fix the auth tests",
    instruction: "Fix the auth tests\n\nThey fail on token refresh.",
    workspace: "D:\\AJAX",
    maxAttempts: 3,
    timeoutMs: 900000,
  });
});

test("task-form: explicit title/model win; blank options omitted (configured defaults apply)", () => {
  const payload = buildTaskPayload({
    goal: "Do the thing",
    title: "  Custom title ",
    modelId: "m1",
    providerId: "anthropic",
  });
  assert.equal(payload.title, "Custom title");
  assert.deepEqual(payload.model, { id: "m1", providerID: "anthropic" });
  assert.equal("agent" in payload, false);
  assert.equal("workspace" in payload, false);
});

test("task-form: blank goal and half-specified model are rejected like the old form", () => {
  assert.throws(() => buildTaskPayload({ goal: "   " }), /empty/);
  assert.throws(() => buildTaskPayload({ goal: "x", modelId: "only-id" }), /both an ID and a provider ID/);
  assert.throws(() => buildTaskPayload({ goal: "x", providerId: "only-provider" }), /both/);
  assert.throws(() => buildTaskPayload({ goal: "x", maxAttempts: "abc" }), /positive whole number/);
});

test("task-form: over-long first lines are capped at the 200-char title limit", () => {
  const title = deriveTitle("x".repeat(300));
  assert.equal(title.length, 200);
  assert.ok(title.endsWith("..."));
  assert.equal(deriveTitle("\n\n  first real line  \nsecond"), "first real line");
});

/* ---------------- dashboard over HTTP ---------------- */

test("dashboard: minimal command view and logic modules are served at the launch path", async (t) => {
  const { baseUrl } = await makeServer(t);
  const res = await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(5000) });
  assert.equal(res.status, 200);
  const html = await res.text();
  for (const marker of ["activeProgress", "taskGoal", "createTaskForm", "taskList", "notifyToggle", "detailPanel"]) {
    assert.ok(html.includes(`id="${marker}"`), `dashboard is missing #${marker}`);
  }
  assert.ok(!html.includes("statsCards"), "old analytics cards must not be in the minimal main view");
  assert.match(html, /type="module" src="\/app\.js"/);

  for (const asset of ["/app.js", "/progress.js", "/notifications.js", "/task-form.js", "/styles.css"]) {
    const r = await fetch(`${baseUrl}${asset}`, { signal: AbortSignal.timeout(5000) });
    assert.equal(r.status, 200, asset);
    assert.match(r.headers.get("content-type"), /javascript|css/, asset);
    assert.ok((await r.text()).length > 100, asset);
  }
});

test("dashboard: app.js inlines the logic modules verbatim (works on a running instance without restart)", async () => {
  // The server's static allowlist is /, /app.js, /styles.css; an already
  // running instance reads those from disk per request. app.js therefore
  // carries verbatim copies of the pure modules — this test fails if the
  // copies drift from the unit-tested originals in public/.
  const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
  const appJs = fs.readFileSync(path.join(publicDir, "app.js"), "utf8");
  assert.ok(!/^import[\s(]/m.test(appJs), "app.js must not import files a running instance cannot serve");
  for (const file of ["progress.js", "notifications.js", "task-form.js"]) {
    const code = fs.readFileSync(path.join(publicDir, file), "utf8").trim();
    assert.ok(appJs.includes(code), `app.js copy of ${file} has drifted from public/${file}`);
  }
});

test("dashboard: navbar wordmark restored; logo kept as favicon assets (monochrome SVG + PNGs)", async (t) => {
  const { baseUrl } = await makeServer(t);
  const html = await (await fetch(`${baseUrl}/`, { signal: AbortSignal.timeout(5000) })).text();
  assert.match(html, /<span class="wordmark">AJAX<\/span>/, "navbar keeps the text wordmark");
  assert.ok(!html.includes('class="brand-logo"'), "graphic logo must not appear in the navbar (favicon only)");
  assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="\/logo\.svg">/);
  assert.match(html, /<link rel="icon" type="image\/png" sizes="32x32" href="\/favicon-32\.png">/);
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png">/);
  const css = await (await fetch(`${baseUrl}/styles.css`, { signal: AbortSignal.timeout(5000) })).text();
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important/, "hidden attribute must win over .token-form display:flex");

  for (const route of ["/logo.svg", "/favicon.svg"]) {
    const r = await fetch(`${baseUrl}${route}`, { signal: AbortSignal.timeout(5000) });
    assert.equal(r.status, 200, route);
    assert.match(r.headers.get("content-type"), /image\/svg\+xml/, route);
    const svg = await r.text();
    assert.match(svg, /viewBox="0 0 640 640"/, route);
    assert.match(svg, /fill="#000000"/, route);
    assert.match(svg, /stroke="#ffffff"/, route);
  }
  for (const route of ["/favicon-32.png", "/favicon.png", "/apple-touch-icon.png"]) {
    const r = await fetch(`${baseUrl}${route}`, { signal: AbortSignal.timeout(5000) });
    assert.equal(r.status, 200, route);
    assert.match(r.headers.get("content-type"), /image\/png/, route);
    const bytes = new Uint8Array(await r.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47], `${route} must be a PNG`);
    assert.ok(bytes.length > 100, route);
  }
});

test("dashboard regression: AJAX ok pill requires authenticated detail; danger stays neutral; rows wrap narrowly", async () => {
  const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "styles.css"), "utf8");
  const appJs = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "app.js"), "utf8");

  // The green/ok AJAX pill must be painted from the authenticated detail
  // response, never from the public /health probe alone.
  const detailAt = appJs.indexOf('const detail = await api("/api/health?detail=1")');
  const okAt = appJs.indexOf('AJAX: online (v${detail.version})');
  assert.ok(detailAt !== -1 && okAt > detailAt, "AJAX ok pill must follow the authenticated detail call");
  assert.ok(!appJs.includes("minimal.version"), "public /health response must not drive the ok pill");

  // Red (--bad) is for error/failed states only: the idle Delete button is neutral.
  assert.doesNotMatch(css, /button\.danger\s*\{[^}]*var\(--bad\)/);

  // Narrow viewports: task titles wrap onto their own line instead of
  // collapsing between the nowrap status/time chips.
  assert.match(css, /@media \(max-width: 640px\) \{[^}]*\.task-row \{ flex-wrap: wrap;/);
  assert.match(css, /\.task-row \.t \{ flex: 1 1 100%;/);
});

/* ---------------- dashboard session bootstrap ---------------- */

function bootstrapHeaders(baseUrl, extra = {}) {
  return { "Content-Type": "application/json", "X-AJAX-Dashboard": "1", Origin: baseUrl, ...extra };
}

test("dashboard session: loopback same-origin bootstrap issues HttpOnly cookie, never the operator secret", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);

  // Session check before bootstrap is unauthenticated.
  const anon = await fetch(`${baseUrl}/api/dashboard/session`, { signal: AbortSignal.timeout(5000) });
  assert.equal(anon.status, 401);

  // No Origin (non-browser / cross-site style call) or missing header: refused.
  const noOrigin = await fetch(`${baseUrl}/api/dashboard/bootstrap`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-AJAX-Dashboard": "1" },
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(noOrigin.status, 403);
  const noHeader = await fetch(`${baseUrl}/api/dashboard/bootstrap`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(noHeader.status, 403);
  const evilOrigin = await fetch(`${baseUrl}/api/dashboard/bootstrap`, {
    method: "POST",
    headers: bootstrapHeaders(baseUrl, { Origin: "https://evil.example" }),
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(evilOrigin.status, 403);

  const res = await fetch(`${baseUrl}/api/dashboard/bootstrap`, {
    method: "POST",
    headers: bootstrapHeaders(baseUrl),
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(res.status, 200);
  const setCookie = res.headers.get("set-cookie") ?? "";
  assert.match(setCookie, /^ajax_session=[^;]+; HttpOnly; Path=\/; SameSite=Strict/);
  assert.ok(!setCookie.includes(TOKENS.operator), "cookie must not contain the operator secret");
  const bodyText = await res.text();
  assert.equal(JSON.parse(bodyText).role, "operator");
  assert.ok(!bodyText.includes(TOKENS.operator), "response must not contain the operator secret");
  const cookie = setCookie.split(";")[0];

  // Cookie alone authenticates reads, session check reports the operator role.
  const session = await fetch(`${baseUrl}/api/dashboard/session`, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(5000) });
  assert.equal(session.status, 200);
  assert.deepEqual((await session.json()).role, "operator");

  const list = await fetch(`${baseUrl}/api/tasks?limit=5`, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(5000) });
  assert.equal(list.status, 200);

  // Operator role intact: audit stays admin-only under the cookie session.
  const audit = await fetch(`${baseUrl}/api/audit`, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(5000) });
  assert.equal(audit.status, 403);

  // CSRF: cookie-authenticated mutation without the custom header is refused...
  const csrf = await fetch(`${baseUrl}/api/tasks`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie, Origin: baseUrl },
    body: JSON.stringify({ title: "csrf probe", instruction: "must not be created", workspace: tmp }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(csrf.status, 403);

  // ...and with the header it runs the real creation path.
  const created = await fetch(`${baseUrl}/api/tasks`, {
    method: "POST",
    headers: bootstrapHeaders(baseUrl, { Cookie: cookie }),
    body: JSON.stringify({ title: "Cookie session task", instruction: "created via dashboard session", workspace: tmp }),
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(created.status, 201, await created.clone().text().catch(() => ""));
  const createdJson = await created.json();
  // The CSRF-refused probe was never created.
  const probeList = await api(baseUrl, "/api/tasks?status=queued&limit=50", { token: TOKENS.viewer });
  assert.ok(!probeList.json.tasks.some((task) => task.title === "csrf probe"));
  await waitFor(async () => {
    const r = await api(baseUrl, `/api/tasks/${createdJson.task.id}/result`, { token: TOKENS.viewer });
    return r.json.status === "succeeded" ? r.json : null;
  });

  // Bearer auth keeps working independently of the cookie.
  const bearer = await fetch(`${baseUrl}/api/tasks?limit=1`, {
    headers: { Authorization: `Bearer ${TOKENS.operator}` },
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(bearer.status, 200);

  // Logout revokes the session.
  const logout = await fetch(`${baseUrl}/api/dashboard/logout`, {
    method: "POST",
    headers: bootstrapHeaders(baseUrl, { Cookie: cookie }),
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(logout.status, 200);
  const afterLogout = await fetch(`${baseUrl}/api/tasks?limit=1`, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(5000) });
  assert.equal(afterLogout.status, 401);
});

test("dashboard session: bootstrap refused when no operator token is configured", async (t) => {
  const { baseUrl } = await makeServer(t, { env: { AJAX_OPERATOR_TOKEN: "" } });
  const res = await fetch(`${baseUrl}/api/dashboard/bootstrap`, {
    method: "POST",
    headers: bootstrapHeaders(baseUrl),
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(res.status, 403);
  assert.ok(!((res.headers.get("set-cookie") ?? "").includes("ajax_session=")));
});

test("dashboard session: bootstrap refused when the server is not loopback-bound", async (t) => {
  const { baseUrl, config } = await makeServer(t);
  // makeServer does not forward config overrides; flip the live config the
  // bootstrap guard reads (the test listener itself stays on loopback).
  config.host = "0.0.0.0";
  config.allowRemote = true;
  const res = await fetch(`${baseUrl}/api/dashboard/bootstrap`, {
    method: "POST",
    headers: bootstrapHeaders(baseUrl),
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(res.status, 403);
  assert.ok(!((res.headers.get("set-cookie") ?? "").includes("ajax_session=")));
});

test("dashboard: submission built by task-form runs through the existing POST /api/tasks path", async (t) => {
  const { baseUrl, tmp } = await makeServer(t);
  const body = buildTaskPayload({ goal: "Dashboard task via goal box", workspace: tmp });
  assert.equal(body.title, "Dashboard task via goal box");

  const created = await api(baseUrl, "/api/tasks", { token: TOKENS.operator, method: "POST", body });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  assert.equal(created.json.task.title, "Dashboard task via goal box");
  assert.match(created.json.task.status, /queued|running/);

  const taskId = created.json.task.id;
  const result = await waitFor(async () => {
    const r = await api(baseUrl, `/api/tasks/${taskId}/result`, { token: TOKENS.viewer });
    return r.json.status === "succeeded" ? r.json : null;
  });
  assert.match(result.result.text, /Dashboard task via goal box/);
});
