import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { AjaxError } from "./errors.js";

const execFileAsync = promisify(execFile);

export function opencodeUnavailable(message, details) {
  return new AjaxError(503, "opencode_unavailable", message, details);
}

function errorMessageFromBody(status, body, text) {
  const candidates = [
    body?.message,
    body?.error?.message,
    body?.data?.message,
    body?.name,
    typeof body?.error === "string" ? body.error : undefined,
  ];
  const found = candidates.find((c) => typeof c === "string" && c.length > 0);
  if (found) return found.slice(0, 500);
  return text ? text.slice(0, 500) : `OpenCode HTTP ${status}`;
}

/** Extract the last assistant reply (text + tool summary) from V2 session messages. */
export function extractAssistantResult(messages = []) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg?.type !== "assistant") continue;
    const content = Array.isArray(msg.content) ? msg.content : [];
    const text = content
      .filter((p) => p?.type === "text" && typeof p.text === "string")
      .map((p) => p.text)
      .join("\n")
      .trim();
    const tools = content
      .filter((p) => p?.type === "tool")
      .map((p) => ({
        name: String(p.name ?? "unknown").slice(0, 128),
        state: String(p.state?.type ?? p.state?.status ?? (p.executed ? "completed" : "unknown")),
      }));
    const errorMessage =
      msg.error?.message ?? msg.error?.data?.message ?? (typeof msg.error === "string" ? msg.error : null);
    // Which provider/model actually ran — the key diagnostic context when a
    // provider transport fails (e.g. ECONNREFUSED from an unreachable proxy).
    const modelId =
      (typeof msg.model?.id === "string" && msg.model.id) || (typeof msg.modelID === "string" && msg.modelID) || null;
    const providerID =
      (typeof msg.model?.providerID === "string" && msg.model.providerID) ||
      (typeof msg.providerID === "string" && msg.providerID) ||
      null;
    return {
      text,
      tools,
      finish: msg.finish ?? null,
      errorMessage: errorMessage ? String(errorMessage).slice(0, 1000) : null,
      messageId: msg.id ?? null,
      modelId,
      providerID,
      hasAssistant: true,
    };
  }
  return { text: "", tools: [], finish: null, errorMessage: null, messageId: null, modelId: null, providerID: null, hasAssistant: false };
}

export function unwrapData(json) {
  if (json && typeof json === "object" && !Array.isArray(json) && "data" in json) return json.data;
  return json;
}

/**
 * HTTP client for the OpenCode V2 server API.
 * baseUrl: explicit URL, or "auto" (discover background service).
 * Model/provider are never hardcoded: callers pass agent/model through only
 * when a task specifies them; otherwise OpenCode's own config applies.
 */
export class OpenCodeClient {
  constructor({ baseUrl = "auto", password = "", fetchImpl = fetch, requestTimeoutMs = 30000 } = {}) {
    this.configuredBaseUrl = baseUrl;
    this.password = password;
    this.fetchImpl = fetchImpl;
    this.requestTimeoutMs = requestTimeoutMs;
    this._resolvedBaseUrl = baseUrl !== "auto" ? baseUrl.replace(/\/+$/, "") : null;
  }

  async resolveBaseUrl() {
    if (this._resolvedBaseUrl) return this._resolvedBaseUrl;
    let stdout = "";
    try {
      ({ stdout } = await execFileAsync("opencode", ["service", "status"], { timeout: 8000, windowsHide: true }));
    } catch (err) {
      throw opencodeUnavailable("Could not run `opencode service status` to discover the OpenCode server", {
        cause: String(err?.message ?? err).slice(0, 300),
      });
    }
    const match = stdout.match(/https?:\/\/[^\s"']+/);
    if (!match) {
      throw opencodeUnavailable(
        "OpenCode background service URL not found in `opencode service status` output. " +
          "Start one with: opencode serve --hostname 127.0.0.1 --port 4096 and set OPENCODE_BASE_URL to it."
      );
    }
    this._resolvedBaseUrl = match[0].replace(/\/+$/, "");
    return this._resolvedBaseUrl;
  }

  invalidateBaseUrl() {
    if (this.configuredBaseUrl === "auto") this._resolvedBaseUrl = null;
  }

  async _request(method, pathname, { body, timeoutMs, signal } = {}) {
    const base = await this.resolveBaseUrl();
    const url = `${base}${pathname}`;
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.password) {
      headers.Authorization = `Basic ${Buffer.from(`opencode:${this.password}`).toString("base64")}`;
    }
    const timeoutSignal = AbortSignal.timeout(timeoutMs ?? this.requestTimeoutMs);
    const finalSignal = signal ? AbortSignal.any([timeoutSignal, signal]) : timeoutSignal;
    let res;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: finalSignal,
      });
    } catch (err) {
      this.invalidateBaseUrl();
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        throw opencodeUnavailable(`OpenCode request timed out: ${method} ${pathname}`, { cause: String(err.message).slice(0, 300) });
      }
      throw opencodeUnavailable(`Cannot reach OpenCode at ${base} (${method} ${pathname})`, {
        cause: String(err?.cause?.message ?? err?.message ?? err).slice(0, 300),
      });
    }
    const text = await res.text();
    // Bound retention of a malformed/runaway OpenCode response. 64 MiB is far
    // above any legitimate session/message payload AJAX requests (200-message
    // pages), and turns an unbounded body into an explicit error instead of
    // unbounded memory use.
    if (text.length > 64 * 1024 * 1024) {
      throw new AjaxError(502, "opencode_error", `OpenCode ${method} ${pathname} response exceeded 64 MiB`, {
        opencodeStatus: res.status,
      });
    }
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    if (!res.ok) {
      const hint =
        res.status === 401
          ? " — the OpenCode server requires a password. Set OPENCODE_SERVER_PASSWORD (same value the server was started with; the CLI's own `opencode api` injects background-service auth internally, raw HTTP cannot), or start a dedicated server with a pinned password: OPENCODE_SERVER_PASSWORD=<pw> opencode serve --hostname 127.0.0.1 --port 4096 and set OPENCODE_BASE_URL to it."
          : "";
      throw new AjaxError(
        res.status === 404 ? 404 : 502,
        "opencode_error",
        `OpenCode ${method} ${pathname} failed (${res.status}): ${errorMessageFromBody(res.status, json, text)}${hint}`,
        { opencodeStatus: res.status }
      );
    }
    return { json, status: res.status };
  }

  async info() {
    const { json } = await this._request("GET", "/api/info");
    return json;
  }

  async ping() {
    try {
      const info = await this.info();
      return { ok: true, version: info?.version ?? null, baseUrl: await this.resolveBaseUrl() };
    } catch (err) {
      return { ok: false, error: err.message, baseUrl: this.configuredBaseUrl };
    }
  }

  async listSessions(limit = 50) {
    const { json } = await this._request("GET", `/api/session?limit=${encodeURIComponent(limit)}`);
    const data = unwrapData(json);
    return Array.isArray(data) ? data : [];
  }

  async activeSessions() {
    const { json } = await this._request("GET", "/api/session/active");
    const data = unwrapData(json);
    // Callers do `sessionID in active`, which throws on primitives and is
    // meaningless for arrays/strings. Anything but a plain object map is a
    // malformed response; normalize to "nothing known active".
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  }

  async createSession({ title, workspace, agent, model } = {}, { timeoutMs } = {}) {
    const body = {};
    if (title) body.title = title;
    if (agent) body.agent = agent;
    if (model) body.model = model;
    if (workspace) body.location = { directory: workspace };
    const { json } = await this._request("POST", "/api/session", { body, timeoutMs });
    const session = unwrapData(json);
    if (!session?.id) throw new AjaxError(502, "opencode_error", "OpenCode create-session response had no session id");
    return session;
  }

  async getSession(sessionID, { timeoutMs } = {}) {
    const { json } = await this._request("GET", `/api/session/${encodeURIComponent(sessionID)}`, { timeoutMs });
    return unwrapData(json);
  }

  async deleteSession(sessionID) {
    await this._request("DELETE", `/api/session/${encodeURIComponent(sessionID)}`);
  }

  async prompt(sessionID, text, { timeoutMs } = {}) {
    const { json } = await this._request("POST", `/api/session/${encodeURIComponent(sessionID)}/prompt`, {
      body: { text },
      timeoutMs,
    });
    return unwrapData(json);
  }

  async waitForIdle(sessionID, timeoutMs) {
    await this._request("POST", `/api/experimental/session/${encodeURIComponent(sessionID)}/wait`, {
      timeoutMs: Math.max(timeoutMs ?? this.requestTimeoutMs, 1000),
    });
  }

  async listMessages(sessionID, { limit = 100, order = "asc", timeoutMs } = {}) {
    const q = new URLSearchParams({ limit: String(limit), order });
    const { json } = await this._request("GET", `/api/session/${encodeURIComponent(sessionID)}/message?${q}`, { timeoutMs });
    const data = unwrapData(json);
    return Array.isArray(data) ? data : [];
  }

  async interrupt(sessionID) {
    const { json } = await this._request("POST", `/api/session/${encodeURIComponent(sessionID)}/interrupt`, {});
    return unwrapData(json) ?? {};
  }

  /**
   * Subscribe to the OpenCode SSE event stream with reconnect/backoff.
   * Best-effort: execution correctness never depends on this stream.
   */
  streamEvents(onEvent, { onError } = {}) {
    const controller = new AbortController();
    let stopped = false;
    const loop = async () => {
      let delay = 1000;
      while (!stopped) {
        try {
          const base = await this.resolveBaseUrl();
          const headers = { Accept: "text/event-stream" };
          if (this.password) {
            headers.Authorization = `Basic ${Buffer.from(`opencode:${this.password}`).toString("base64")}`;
          }
          const res = await this.fetchImpl(`${base}/api/event`, { headers, signal: controller.signal });
          if (!res.ok || !res.body) throw new Error(`OpenCode event stream HTTP ${res.status}`);
          delay = 1000;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            // A peer that never sends a frame delimiter must not grow this
            // buffer without bound; drop the oversized partial frame.
            if (buffer.length > 1024 * 1024) buffer = "";
            let idx;
            while ((idx = buffer.indexOf("\n\n")) !== -1) {
              const chunk = buffer.slice(0, idx);
              buffer = buffer.slice(idx + 2);
              const dataLines = chunk
                .split(/\r?\n/)
                .filter((l) => l.startsWith("data:"))
                .map((l) => l.slice(5).trim());
              if (dataLines.length === 0) continue;
              try {
                onEvent(JSON.parse(dataLines.join("\n")));
              } catch {
                // non-JSON SSE payloads are ignored
              }
            }
          }
          if (!stopped) throw new Error("OpenCode event stream closed");
        } catch (err) {
          if (stopped) return;
          this.invalidateBaseUrl();
          onError?.(err);
          await new Promise((r) => setTimeout(r, delay));
          delay = Math.min(delay * 2, 5000);
        }
      }
    };
    const done = loop();
    return {
      stop: () => {
        stopped = true;
        controller.abort();
      },
      done,
    };
  }
}

/** In-memory OpenCode stand-in for tests and offline demo (`AJAX_MOCK_OPENCODE=1`). */
export class FakeOpenCodeClient {
  constructor() {
    this.sessions = new Map();
    this.counter = 0;
    this.failNextPrompts = 0;
    this._listeners = new Set();
  }

  async info() {
    return { version: "fake-1", fake: true };
  }

  async ping() {
    return { ok: true, version: "fake-1", baseUrl: "fake://opencode" };
  }

  async createSession({ title, workspace, agent, model } = {}) {
    const id = `ses_fake${++this.counter}`;
    const session = { id, title: title ?? null, agent: agent ?? null, model: model ?? null, location: { directory: workspace ?? null } };
    this.sessions.set(id, { session, messages: [], busy: false });
    this._emit({ type: "session.created", data: { sessionID: id } });
    return session;
  }

  async getSession(sessionID) {
    return this._require(sessionID).session;
  }

  async listSessions() {
    return [...this.sessions.values()].map((s) => s.session);
  }

  async activeSessions() {
    const out = {};
    for (const [id, s] of this.sessions) if (s.busy) out[id] = { type: "busy" };
    return out;
  }

  async prompt(sessionID, text) {
    const entry = this._require(sessionID);
    if (this.failNextPrompts > 0) {
      this.failNextPrompts--;
      throw new AjaxError(502, "opencode_error", "Fake OpenCode prompt failure (injected)");
    }
    entry.busy = true;
    entry.messages.push({ id: `msg_fake${entry.messages.length + 1}`, type: "user", text, time: { created: Date.now() } });
    this._emit({ type: "session.execution.started", data: { sessionID } });
    setTimeout(() => {
      const firstLine = String(text).split(/\r?\n/).find((l) => l.trim().length > 0) ?? "";
      entry.messages.push({
        id: `msg_fake${entry.messages.length + 1}`,
        type: "assistant",
        content: [
          { type: "tool", id: "tool_1", name: "fake.echo", executed: true, state: { type: "completed" }, time: { created: Date.now() } },
          { type: "text", text: `Fake OpenCode executed: ${firstLine.slice(0, 120)}` },
        ],
        finish: "stop",
        time: { created: Date.now(), completed: Date.now() },
      });
      entry.busy = false;
      this._emit({ type: "session.tool.success", data: { sessionID, tool: "fake.echo" } });
      this._emit({ type: "session.execution.succeeded", data: { sessionID } });
    }, 10);
    return { id: `msg_fake${entry.messages.length}` };
  }

  async waitForIdle(sessionID, timeoutMs = 5000) {
    const entry = this._require(sessionID);
    const deadline = Date.now() + timeoutMs;
    while (entry.busy) {
      if (Date.now() > deadline) throw opencodeUnavailable("Fake OpenCode wait timed out");
      await new Promise((r) => setTimeout(r, 5));
    }
  }

  async listMessages(sessionID, { limit = 100, order = "asc" } = {}) {
    // Mirror the real API: asc returns the oldest `limit`, desc the newest.
    const all = [...this._require(sessionID).messages];
    const ordered = order === "desc" ? all.reverse() : all;
    return ordered.slice(0, limit);
  }

  async interrupt(sessionID) {
    const entry = this._sessionsGet(sessionID);
    if (!entry) return { interrupted: false };
    const wasBusy = entry.busy;
    entry.busy = false;
    return { interrupted: wasBusy };
  }

  async deleteSession(sessionID) {
    this.sessions.delete(sessionID);
  }

  streamEvents(onEvent) {
    this._listeners.add(onEvent);
    return { stop: () => this._listeners.delete(onEvent), done: Promise.resolve() };
  }

  _emit(event) {
    for (const fn of this._listeners) {
      try {
        fn(event);
      } catch {}
    }
  }

  _sessionsGet(sessionID) {
    return this.sessions.get(sessionID);
  }

  _require(sessionID) {
    const entry = this.sessions.get(sessionID);
    if (!entry) throw new AjaxError(404, "opencode_error", `Fake session not found: ${sessionID}`);
    return entry;
  }
}

export function createOpenCodeClient(config) {
  if (config.opencode?.mock) return new FakeOpenCodeClient();
  return new OpenCodeClient({
    baseUrl: config.opencode.baseUrl,
    password: config.opencode.password,
  });
}
