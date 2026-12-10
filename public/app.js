"use strict";

const $ = (id) => document.getElementById(id);
let token = localStorage.getItem("ajax_token") ?? "";
let selectedTaskId = null;
let selectedSessionId = null;
let eventSource = null;
let refreshTimer = null;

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
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) {
    const message = json?.error?.message ?? `HTTP ${res.status}`;
    throw new Error(message);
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
    const minimal = await (await fetch("/health")).json();
    setPill("ajaxStatus", `AJAX: online (v${minimal.version})`, "ok");
  } catch {
    setPill("ajaxStatus", "AJAX: offline", "bad");
    return;
  }
  if (!token) {
    setPill("opencodeStatus", "OpenCode: connect with a token", "");
    return;
  }
  try {
    const detail = await api("/api/health?detail=1");
    const oc = detail.opencode;
    setPill("opencodeStatus", oc.ok ? `OpenCode: online (v${oc.version})` : `OpenCode: offline`, oc.ok ? "ok" : "bad");
  } catch (err) {
    setPill("opencodeStatus", `OpenCode: ${err.message}`, "bad");
  }
}

async function detectRole() {
  if (!token) { $("roleLabel").textContent = ""; $("auditPanel").hidden = true; return; }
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

function taskCard(task) {
  const card = document.createElement("div");
  card.className = "task-card" + (task.id === selectedTaskId ? " selected" : "");
  card.innerHTML = `
    <div class="t">${escapeHtml(task.title)}</div>
    <div class="m"><span class="status status-${escapeHtml(task.status)}">${escapeHtml(task.status)}</span>
    · ${escapeHtml(task.id)} · attempt ${task.attempts}/${task.maxAttempts}
    ${task.sessionID ? `· session ${escapeHtml(task.sessionID)}` : ""}
    ${task.error ? `<br>⚠ ${escapeHtml(task.error.message)}` : ""}</div>`;
  card.addEventListener("click", () => selectTask(task.id));
  return card;
}

async function loadTasks() {
  if (!token) return;
  try {
    const summary = await api("/api/tasks/summary");
    const c = summary.counts;
    $("statsCards").innerHTML = [
      ["Active", c.queued + c.running],
      ["Running", c.running],
      ["Queued", c.queued],
      ["Completed", c.succeeded],
      ["Failed", c.failed],
      ["Cancelled", c.cancelled],
    ].map(([label, num]) => `<div class="stat-card"><div class="num">${num}</div><div class="label">${label}</div></div>`).join("");
    $("countActive").textContent = c.queued + c.running;
    $("countCompleted").textContent = c.succeeded;
    $("countFailed").textContent = c.failed + c.cancelled;

    const [active, completed, failed] = await Promise.all([
      api("/api/tasks?limit=30&offset=0").then((r) => r.tasks.filter((t) => ["queued", "running"].includes(t.status))),
      api("/api/tasks?status=succeeded&limit=30"),
      api("/api/tasks?status=failed&limit=15").then(async (r) => {
        const cancelled = await api("/api/tasks?status=cancelled&limit=15");
        return [...r.tasks, ...cancelled.tasks];
      }),
    ]);
    const render = (el, tasks) => {
      el.innerHTML = "";
      if (!tasks.length) el.innerHTML = '<p class="muted">None</p>';
      for (const t of tasks) el.appendChild(taskCard(t));
    };
    render($("activeTasks"), active);
    render($("completedTasks"), completed.tasks);
    render($("failedTasks"), failed);
  } catch (err) {
    toast(err.message, true);
  }
}

async function loadSessions() {
  if (!token) return;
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

async function selectTask(id) {
  selectedTaskId = id;
  $("detailPanel").hidden = false;
  $("taskEvents").innerHTML = "";
  await refreshTaskDetail();
  connectTaskEvents(id);
  loadTaskFiles();
}

async function refreshTaskDetail() {
  if (!selectedTaskId) return;
  try {
    const { task } = await api(`/api/tasks/${encodeURIComponent(selectedTaskId)}`);
    $("taskDetail").innerHTML = `
      <p><strong>${escapeHtml(task.title)}</strong> <span class="status status-${escapeHtml(task.status)}">${escapeHtml(task.status)}</span></p>
      <p class="muted">ID: <code>${escapeHtml(task.id)}</code><br>
      Workspace: ${escapeHtml(task.workspace ?? "(OpenCode server default)")}<br>
      Session: ${task.sessionID ? `<code>${escapeHtml(task.sessionID)}</code>` : "—"}<br>
      Agent/Model: ${escapeHtml(task.agent ?? "default")} / ${task.model ? escapeHtml(task.model.providerID + "/" + task.model.id) : "default"}<br>
      Attempts: ${task.attempts}/${task.maxAttempts} · Created: ${escapeHtml(task.createdAt)}${task.finishedAt ? `<br>Finished: ${escapeHtml(task.finishedAt)}` : ""}</p>
      ${task.error ? `<p style="color:var(--bad)">Error: ${escapeHtml(task.error.message)}</p>` : ""}`;
    $("taskResult").textContent = task.result?.text ? task.result.text : task.error ? `ERROR: ${task.error.message}` : "— (no result yet)";
    $("taskHistory").innerHTML = (task.history ?? []).map((h) => `<div class="ev">${escapeHtml(h.ts)} · <strong>${escapeHtml(h.type)}</strong> — ${escapeHtml(h.message)}</div>`).join("");
    const roots = await api(`/api/files/roots?taskId=${encodeURIComponent(task.id)}`).catch(() => null);
    if (roots) $("fileRoots").textContent = roots.roots.join(", ");
  } catch (err) {
    toast(err.message, true);
  }
}

// EventSource cannot send Authorization headers, and the API token must
// never appear in a URL. Exchange it (via header-authenticated fetch) for a
// short-lived SSE ticket and put only that ticket in the stream URL.
let sseTicket = null;
let sseTicketExpiresAt = 0;
async function getSseTicket(force = false) {
  if (!force && sseTicket && Date.now() < sseTicketExpiresAt - 10000) return sseTicket;
  const issued = await api("/api/sse-ticket", { method: "POST", body: "{}" });
  sseTicket = issued.ticket;
  sseTicketExpiresAt = Date.now() + issued.expiresInSeconds * 1000;
  return sseTicket;
}

async function openSse(path, onEvent) {
  if (!token) return null;
  let ticket;
  try {
    ticket = await getSseTicket();
  } catch {
    return null; // polling refresh remains as fallback
  }
  const es = new EventSource(`${path}?ticket=${encodeURIComponent(ticket)}`);
  es.onmessage = onEvent;
  let refreshed = false;
  es.onerror = () => {
    if (!refreshed && es.readyState === EventSource.CLOSED) {
      refreshed = true;
      getSseTicket(true)
        .then((fresh) => {
          es.close();
          const replacement = new EventSource(`${path}?ticket=${encodeURIComponent(fresh)}`);
          replacement.onmessage = onEvent;
        })
        .catch(() => {});
    }
  };
  return es;
}

let taskEventSource = null;
async function connectTaskEvents(taskId) {
  taskEventSource?.close();
  taskEventSource = await openSse(`/api/tasks/${encodeURIComponent(taskId)}/events`, (ev) => {
    try {
      const event = JSON.parse(ev.data);
      const div = document.createElement("div");
      div.className = "ev";
      div.textContent = `${event.ts} · ${event.type} ${event.data?.tool ? `(${event.data.tool})` : ""}`;
      $("taskEvents").prepend(div);
    } catch {}
    loadTasks();
    refreshTaskDetail();
  });
}

async function connectGlobalEvents() {
  eventSource?.close();
  let debounce = null;
  eventSource = await openSse("/api/events", () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { loadTasks(); loadSessions(); }, 250);
  });
}

async function loadTaskFiles() {
  if (!selectedTaskId) return;
  const p = $("filePathInput").value || ".";
  try {
    const result = await api(`/api/files/list?taskId=${encodeURIComponent(selectedTaskId)}&path=${encodeURIComponent(p)}`);
    $("fileList").innerHTML = "";
    for (const e of result.entries) {
      const div = document.createElement("div");
      div.className = "file-entry";
      div.textContent = `${e.type === "directory" ? "📁" : "📄"} ${e.name}${e.size !== null && e.size !== undefined ? ` (${e.size} B)` : ""}`;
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

async function refreshAll() {
  await refreshHealth();
  if (!token) return;
  await Promise.all([loadTasks(), loadSessions()]);
  if (selectedTaskId) refreshTaskDetail();
}

function startPolling() {
  clearInterval(refreshTimer);
  refreshTimer = setInterval(refreshAll, 5000);
}

function applyToken(t) {
  token = t.trim();
  if (token) localStorage.setItem("ajax_token", token);
  else localStorage.removeItem("ajax_token");
  $("tokenInput").value = token;
  connectGlobalEvents();
  detectRole().then(refreshAll);
}

$("tokenForm").addEventListener("submit", (e) => {
  e.preventDefault();
  applyToken($("tokenInput").value);
  toast(token ? "Token saved — connected." : "Token cleared.");
});

$("createTaskForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const modelId = $("taskModelId").value.trim();
  const provider = $("taskModelProvider").value.trim();
  const body = {
    title: $("taskTitle").value.trim(),
    instruction: $("taskInstruction").value,
    workspace: $("taskWorkspace").value.trim() || undefined,
    agent: $("taskAgent").value.trim() || undefined,
    maxAttempts: Number($("taskMaxAttempts").value) || undefined,
    timeoutMs: (Number($("taskTimeoutMin").value) || 30) * 60000,
  };
  if (modelId || provider) {
    if (!modelId || !provider) return toast("Model needs both an ID and a provider ID (or leave both blank).", true);
    body.model = { id: modelId, providerID: provider };
  }
  try {
    const { task } = await api("/api/tasks", { method: "POST", body: JSON.stringify(body) });
    toast(`Task created: ${task.id}`);
    e.target.reset();
    $("taskMaxAttempts").value = 3;
    $("taskTimeoutMin").value = 30;
    await loadTasks();
    selectTask(task.id);
  } catch (err) { toast(err.message, true); }
});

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
  try { await api(`/api/tasks/${encodeURIComponent(selectedTaskId)}`, { method: "DELETE" }); toast("Task deleted."); selectedTaskId = null; $("detailPanel").hidden = true; loadTasks(); }
  catch (err) { toast(err.message, true); }
});

$("fileListBtn").addEventListener("click", loadTaskFiles);

// Init
$("tokenInput").value = token;
if (token) {
  connectGlobalEvents();
  detectRole();
}
refreshAll();
startPolling();
