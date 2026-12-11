import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { authenticate, hashToken, requireRole } from "./auth.js";
import { isLoopbackHost } from "./config.js";
import { AjaxError, badRequest, forbidden, notFound, unauthorized } from "./errors.js";
import { assertWorkspaceUsable, createMcpHandler, MCP_PROTOCOL_VERSIONS, SERVER_NAME, SERVER_VERSION, TOOLS } from "./mcp.js";
import { validateCreateTask, validateInstruction, validateModel, validatePagination, validateStatusFilter, LIMITS } from "./validate.js";

const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/progress.js", ["progress.js", "text/javascript; charset=utf-8"]],
  ["/notifications.js", ["notifications.js", "text/javascript; charset=utf-8"]],
  ["/task-form.js", ["task-form.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/logo.svg", ["logo.svg", "image/svg+xml"]],
  ["/favicon.svg", ["logo.svg", "image/svg+xml"]],
  ["/favicon-32.png", ["favicon-32.png", "image/png"]],
  ["/favicon.png", ["favicon-32.png", "image/png"]],
  ["/apple-touch-icon.png", ["apple-touch-icon.png", "image/png"]],
]);

function sendJson(res, status, obj, headers = {}) {
  if (res.writableEnded || res.destroyed) return;
  const body = JSON.stringify(obj);
  try {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    });
    res.end(body);
  } catch {
    // Client disconnected mid-response; nothing useful left to do.
  }
}

function sendApiError(res, err) {
  try {
    if (err instanceof AjaxError) {
      sendJson(res, err.status, { error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } });
    } else {
      console.error("AJAX unhandled error", err);
      sendJson(res, 500, { error: { code: "internal_error", message: "Internal server error" } });
    }
  } catch {}
}

/** decodeURIComponent that turns malformed % escapes into a 400, not a 500. */
function decodePathParam(v) {
  try {
    return decodeURIComponent(v);
  } catch {
    throw badRequest("Invalid URL encoding in path");
  }
}

/** Bound an insertion-ordered Map by evicting oldest entries past max. */
function capMapByAge(map, max) {
  while (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

async function readJsonBody(req, limitBytes = LIMITS.jsonBodyBytes) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limitBytes) throw new AjaxError(413, "payload_too_large", `Request body exceeds ${limitBytes} bytes`);
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw badRequest("Request body is not valid JSON");
  }
}

function actorIp(req) {
  return req.socket?.remoteAddress ?? null;
}

export function createApp(deps) {
  const { config, store, events, audit, client, executor, fileService, screenshotService } = deps;
  const handleMcp = createMcpHandler({ store, executor, events, fileService, client, config, audit, screenshotService });

  // Short-lived SSE tickets: browsers' EventSource cannot send headers, so
  // clients exchange their API token (header, server-to-server or dashboard
  // fetch) for a 5-minute ticket via POST /api/sse-ticket and put only the
  // ticket in the EventSource URL. API tokens themselves never go in URLs.
  const SSE_TICKET_TTL_MS = 300000;
  const sseTickets = new Map(); // sha256(ticket) -> {actor, expiresAt}
  function issueSseTicket(actor) {
    const now = Date.now();
    for (const [hash, entry] of sseTickets) {
      if (entry.expiresAt <= now) sseTickets.delete(hash);
    }
    const ticket = randomBytes(32).toString("base64url");
    sseTickets.set(hashToken(ticket), { actor: { role: actor.role, keyId: actor.keyId }, expiresAt: now + SSE_TICKET_TTL_MS });
    capMapByAge(sseTickets, 4096);
    return { ticket, expiresInSeconds: SSE_TICKET_TTL_MS / 1000 };
  }
  function actorFromSseTicket(url) {
    const ticket = url.searchParams.get("ticket");
    if (!ticket) return null;
    const hash = hashToken(ticket);
    const entry = sseTickets.get(hash);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      sseTickets.delete(hash);
      return null;
    }
    return entry.actor;
  }

  // --- Local dashboard session (server-side credential bootstrap) ---
  // The browser never sees a configured API token. On a loopback-bound
  // server, a same-origin browser request may exchange the *server's own*
  // configured operator credential for an opaque, HttpOnly session cookie;
  // the server maps sha256(cookie) -> that operator actor, so the secret
  // itself never leaves the server (not in JS, HTML, storage, URLs, logs,
  // or responses). Bearer auth for MCP/other clients is unchanged, and
  // cookie actors are only honored on /api routes (never on /mcp).
  // Cookie-authenticated mutations additionally require the custom
  // X-AJAX-Dashboard header (CSRF defense in depth alongside SameSite).
  const DASHBOARD_COOKIE = "ajax_session";
  const DASHBOARD_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
  const dashboardSessions = new Map(); // sha256(sessionId) -> {actor, expiresAt}

  function pruneDashboardSessions() {
    const now = Date.now();
    for (const [hash, entry] of dashboardSessions) {
      if (entry.expiresAt <= now) dashboardSessions.delete(hash);
    }
  }

  function dashboardCookieHeader(sessionId, maxAgeSeconds) {
    // No Secure attribute: this cookie is only ever issued on loopback HTTP
    // (bootstrap is disabled entirely when not loopback-bound). HttpOnly +
    // SameSite=Strict + Path=/ contain it to the local dashboard origin.
    return `${DASHBOARD_COOKIE}=${sessionId}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
  }

  function presentedDashboardSession(req) {
    const header = req.headers.cookie;
    if (typeof header !== "string") return null;
    for (const part of header.split(";")) {
      const eq = part.indexOf("=");
      if (eq === -1) continue;
      if (part.slice(0, eq).trim() === DASHBOARD_COOKIE) {
        const value = part.slice(eq + 1).trim();
        return value ? value : null;
      }
    }
    return null;
  }

  function dashboardSessionEntry(req) {
    const presented = presentedDashboardSession(req);
    if (!presented) return null;
    const hash = hashToken(presented);
    const entry = dashboardSessions.get(hash);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      dashboardSessions.delete(hash);
      return null;
    }
    return { hash, presented, entry };
  }

  function actorFromDashboardCookie(req) {
    const found = dashboardSessionEntry(req);
    return found ? { ...found.entry.actor, viaCookie: true } : null;
  }

  function issueDashboardSession(actor) {
    pruneDashboardSessions();
    const sessionId = randomBytes(32).toString("base64url");
    dashboardSessions.set(hashToken(sessionId), {
      actor: { role: actor.role, keyId: actor.keyId },
      expiresAt: Date.now() + DASHBOARD_SESSION_TTL_MS,
    });
    capMapByAge(dashboardSessions, 4096);
    return sessionId;
  }

  function isLoopbackAddress(addr) {
    const a = String(addr ?? "").replace(/^::ffff:/, "").toLowerCase();
    return a === "127.0.0.1" || a === "::1" || a === "localhost";
  }

  function requestHostName(req) {
    return String(req.headers.host ?? "")
      .replace(/:\d+$/, "")
      .replace(/^\[/, "")
      .replace(/\]$/, "")
      .toLowerCase();
  }

  function dashboardBootstrapAllowed(req) {
    // Strictly local: never mint sessions on a non-loopback-bound server,
    // from a non-loopback client, or for a non-loopback Host (rebinding).
    if (!isLoopbackHost(config.host)) return false;
    if (!isLoopbackAddress(req.socket?.remoteAddress)) return false;
    if (!["127.0.0.1", "localhost", "::1"].includes(requestHostName(req))) return false;
    if (req.headers["x-ajax-dashboard"] !== "1") return false;
    // Browsers always send Origin on POST fetch; require a loopback one.
    const origin = req.headers.origin;
    if (!origin) return false;
    try {
      if (!["127.0.0.1", "localhost", "::1"].includes(new URL(origin).hostname.toLowerCase())) return false;
    } catch {
      return false;
    }
    const fetchSite = req.headers["sec-fetch-site"];
    if (fetchSite && !["same-origin", "none"].includes(String(fetchSite).toLowerCase())) return false;
    return true;
  }

  function actorFor(req, url, { allowSseTicket = false, allowDashboardCookie = false } = {}) {
    if (config.tokens.length === 0 && config.insecureDev) {
      return { role: "admin", keyId: "dev-insecure" };
    }
    let actor = authenticate(req.headers, config.tokens);
    if (!actor && allowDashboardCookie) actor = actorFromDashboardCookie(req);
    if (!actor && allowSseTicket) actor = actorFromSseTicket(url);
    return actor;
  }

  function requireActor(req, url, opts) {
    const actor = actorFor(req, url, opts);
    if (!actor) {
      audit?.record({ actor: null, action: "auth", target: url.pathname, outcome: "denied", ip: actorIp(req) });
      throw unauthorized();
    }
    return actor;
  }

  function streamEvents(req, res, url, { taskId } = {}) {
    const lastEventId = Number.parseInt(req.headers["last-event-id"] ?? "", 10);
    const afterParam = Number.parseInt(url.searchParams.get("after") ?? "", 10);
    const afterSeq = Number.isFinite(lastEventId) ? lastEventId : Number.isFinite(afterParam) ? afterParam : 0;
    if (afterSeq > 0 && typeof events.window === "function" && events.window(afterSeq, taskId).gap) {
      // The replay window evicted events this client never saw. The stream
      // continues with what remains; the gap is logged (seq numbers only).
      console.warn(`AJAX: SSE replay gap for ${taskId ? `task ${taskId}` : "all tasks"}: requested after seq ${afterSeq}, earliest retained is ${events.earliestSeq?.()}`);
    }
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "X-Content-Type-Options": "nosniff",
    });
    const writeEvent = (event) => {
      if (res.writableEnded) return;
      // No `event:` line: named SSE events do not fire EventSource.onmessage,
      // which is what browser/dashboard clients listen on. The type is in data.
      res.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);
    };
    for (const event of events.replay(afterSeq, taskId)) writeEvent(event);
    const unsubscribe = events.subscribe(writeEvent, { taskId });
    const heartbeat = setInterval(() => {
      if (!res.writableEnded) res.write(": heartbeat\n\n");
    }, 25000);
    heartbeat.unref?.();
    const cleanup = () => {
      clearInterval(heartbeat);
      unsubscribe();
    };
    req.on("close", cleanup);
    res.on("close", cleanup);
  }

  async function handle(req, res) {
    const url = new URL(req.url, "http://ajax.local");
    const pathname = url.pathname;
    const method = req.method ?? "GET";
    const ip = actorIp(req);

    try {
      // --- Public health (minimal, no internals) ---
      if (pathname === "/health" && method === "GET") {
        return sendJson(res, 200, { status: "ok", service: SERVER_NAME, version: SERVER_VERSION });
      }

      // --- MCP over HTTP (Streamable HTTP, stateless JSON responses) ---
      if (pathname === "/mcp") {
        // DNS-rebinding guard (MCP transport spec): reject cross-origin
        // browser requests. Non-browser clients (ChatGPT via tunnel-client,
        // OpenCode, curl) send no Origin or a loopback/same-host one.
        const origin = req.headers.origin;
        if (origin) {
          let originOk = false;
          try {
            const o = new URL(origin);
            const hostName = String(req.headers.host ?? "").replace(/:\d+$/, "").replace(/^\[/, "").replace(/\]$/, "");
            originOk =
              ["127.0.0.1", "localhost", "::1"].includes(o.hostname) || o.hostname === hostName;
          } catch {}
          if (!originOk) {
            return sendJson(res, 403, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Forbidden Origin" } });
          }
        }
        const actor = requireActor(req, url);
        if (method !== "POST") {
          // Stateless server: no standalone SSE stream (spec: GET must be
          // text/event-stream or 405; DELETE session termination may be 405).
          return sendJson(res, 405, {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32601, message: "Method not allowed: stateless MCP endpoint accepts POST only" },
          });
        }
        const body = await readJsonBody(req);
        // MCP-Protocol-Version header (2025-11-25 transport): reject
        // unsupported versions on non-initialize requests with 400.
        const protoHeader = req.headers["mcp-protocol-version"];
        const isInitialize = !Array.isArray(body) && body?.method === "initialize";
        if (protoHeader && !isInitialize && !MCP_PROTOCOL_VERSIONS.includes(String(protoHeader))) {
          return sendJson(res, 400, {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32602, message: `Unsupported MCP-Protocol-Version: ${String(protoHeader)}` },
          });
        }
        if (Array.isArray(body)) {
          const responses = [];
          for (const msg of body) {
            const out = await handleMcp(msg, actor);
            if (out) responses.push(out);
          }
          if (responses.length === 0) {
            res.writeHead(202);
            return res.end();
          }
          return sendJson(res, 200, responses);
        }
        const out = await handleMcp(body, actor);
        if (!out) {
          res.writeHead(202);
          return res.end();
        }
        return sendJson(res, 200, out);
      }

      // --- Static dashboard ---
      if (method === "GET" && STATIC_FILES.has(pathname)) {
        const [file, contentType] = STATIC_FILES.get(pathname);
        const filePath = path.join(config.rootDir, "public", file);
        let data;
        try {
          data = fs.readFileSync(filePath);
        } catch {
          throw notFound("Dashboard asset");
        }
        res.writeHead(200, {
          "Content-Type": contentType,
          "Content-Length": data.length,
          // no-store: a browser must never keep serving a stale dashboard
          // bundle after the files on disk change (no validators are sent).
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'",
        });
        return res.end(data);
      }
      if (pathname === "/favicon.ico" && method === "GET") {
        res.writeHead(204);
        return res.end();
      }

      // --- Everything under /api requires authentication (except minimal health) ---
      if (pathname.startsWith("/api/")) {
        if (pathname === "/api/health" && method === "GET") {
          const actor = actorFor(req, url, { allowDashboardCookie: true });
          const wantsDetail = url.searchParams.get("detail") === "1";
          if (wantsDetail && !actor) throw unauthorized("Authentication required for detailed health");
          const base = { status: "ok", service: SERVER_NAME, version: SERVER_VERSION };
          if (!actor) return sendJson(res, 200, base);
          requireRole(actor, "viewer");
          const opencode = await client.ping();
          const counts = {};
          for (const s of ["queued", "running", "succeeded", "failed", "cancelled"]) {
            counts[s] = store.list({ status: s, limit: 1 }).total;
          }
          return sendJson(res, 200, { ...base, opencode, counts, uptimeSeconds: Math.round(process.uptime()) });
        }

        // --- Dashboard session bootstrap (unauthenticated by design; the
        // credential used is server-side only and never sent to the client) ---
        if (pathname === "/api/dashboard/bootstrap" && method === "POST") {
          await readJsonBody(req).catch(() => ({}));
          const operator = config.tokens.find((t) => t.role === "operator");
          if (!dashboardBootstrapAllowed(req) || !operator) {
            throw forbidden("Automatic local dashboard sign-in is unavailable on this server");
          }
          const actor = { role: operator.role, keyId: operator.keyId };
          const sessionId = issueDashboardSession(actor);
          audit?.record({ actor, action: "dashboard.session.bootstrap", target: null, outcome: "ok", ip });
          return sendJson(
            res,
            200,
            { authenticated: true, role: actor.role },
            { "Set-Cookie": dashboardCookieHeader(sessionId, Math.floor(DASHBOARD_SESSION_TTL_MS / 1000)) },
          );
        }

        if (pathname === "/api/dashboard/session" && method === "GET") {
          const found = dashboardSessionEntry(req);
          if (found) {
            // Sliding renewal: keep an actively used local session alive.
            found.entry.expiresAt = Date.now() + DASHBOARD_SESSION_TTL_MS;
            return sendJson(
              res,
              200,
              { authenticated: true, role: found.entry.actor.role, via: "cookie" },
              { "Set-Cookie": dashboardCookieHeader(found.presented, Math.floor(DASHBOARD_SESSION_TTL_MS / 1000)) },
            );
          }
          if (config.tokens.length === 0 && config.insecureDev) {
            return sendJson(res, 200, { authenticated: true, role: "admin", via: "dev" });
          }
          throw unauthorized("No dashboard session");
        }

        if (pathname === "/api/dashboard/logout" && method === "POST") {
          await readJsonBody(req).catch(() => ({}));
          if (req.headers["x-ajax-dashboard"] !== "1") {
            throw forbidden("Dashboard logout requires the X-AJAX-Dashboard header");
          }
          const found = dashboardSessionEntry(req);
          if (found) dashboardSessions.delete(found.hash);
          audit?.record({ actor: found?.entry.actor ?? null, action: "dashboard.session.logout", target: null, outcome: "ok", ip });
          return sendJson(res, 200, { authenticated: false }, { "Set-Cookie": dashboardCookieHeader("", 0) });
        }

        const isSse = pathname === "/api/events" || /^\/api\/tasks\/[^/]+\/events$/.test(pathname);
        const actor = requireActor(req, url, { allowSseTicket: isSse, allowDashboardCookie: true });

        // CSRF: cookie-authenticated mutations must carry the custom header
        // that cross-site forms/simple requests cannot set. Bearer and SSE
        // ticket actors are unaffected.
        if (actor.viaCookie && !["GET", "HEAD", "OPTIONS"].includes(method) && req.headers["x-ajax-dashboard"] !== "1") {
          throw forbidden("Dashboard session requests require the X-AJAX-Dashboard header");
        }

        if (pathname === "/api/tasks/summary" && method === "GET") {
          requireRole(actor, "viewer");
          const counts = {};
          let total = 0;
          for (const s of ["queued", "running", "succeeded", "failed", "cancelled"]) {
            counts[s] = store.list({ status: s, limit: 1 }).total;
            total += counts[s];
          }
          return sendJson(res, 200, { total, counts });
        }

        if (pathname === "/api/tasks" && method === "POST") {
          requireRole(actor, "operator");
          const input = validateCreateTask(await readJsonBody(req));
          assertWorkspaceUsable(input.workspace, config.workspaceRoots);
          const { task, deduplicated } = store.create({
            ...input,
            createdBy: { role: actor.role, keyId: actor.keyId },
          });
          if (!deduplicated) {
            store.appendHistory(task, "task.created", "Task created");
            events.emit("task.created", { title: task.title }, task.id);
            audit?.record({ actor, action: "task.create", target: task.id, outcome: "ok", ip, detail: { title: task.title } });
            executor.enqueue(task.id);
          } else {
            audit?.record({ actor, action: "task.create", target: task.id, outcome: "deduplicated", ip });
          }
          return sendJson(res, deduplicated ? 200 : 201, { task, deduplicated }, deduplicated ? { "X-Idempotent-Replayed": "true" } : {});
        }

        if (pathname === "/api/tasks" && method === "GET") {
          requireRole(actor, "viewer");
          const { limit, offset } = validatePagination(Object.fromEntries(url.searchParams));
          const status = validateStatusFilter(Object.fromEntries(url.searchParams));
          const { tasks, total } = store.list({ status, limit, offset });
          return sendJson(res, 200, { tasks, total, limit, offset });
        }

        const taskMatch = pathname.match(/^\/api\/tasks\/([^/]+)(?:\/(.+))?$/);
        if (taskMatch) {
          const taskId = decodePathParam(taskMatch[1]);
          const sub = taskMatch[2] ?? "";
          if (sub === "" && method === "GET") {
            requireRole(actor, "viewer");
            return sendJson(res, 200, { task: store.require(taskId) });
          }
          if (sub === "" && method === "DELETE") {
            requireRole(actor, "admin");
            const task = store.require(taskId);
            if (["queued", "running"].includes(task.status)) {
              throw new AjaxError(409, "conflict", "Cancel the task before deleting it");
            }
            store.remove(taskId);
            audit?.record({ actor, action: "task.delete", target: taskId, outcome: "ok", ip });
            events.emit("task.deleted", {}, taskId);
            return sendJson(res, 200, { deleted: true, id: taskId });
          }
          if (sub === "result" && method === "GET") {
            requireRole(actor, "viewer");
            const task = store.require(taskId);
            return sendJson(res, 200, { taskId: task.id, status: task.status, result: task.result, error: task.error, finishedAt: task.finishedAt });
          }
          if (sub === "events" && method === "GET") {
            requireRole(actor, "viewer");
            store.require(taskId);
            return streamEvents(req, res, url, { taskId });
          }
          if (sub === "instructions" && method === "POST") {
            requireRole(actor, "operator");
            const { text } = validateInstruction(await readJsonBody(req));
            const task = executor.sendInstruction(taskId, text);
            audit?.record({ actor, action: "task.instruction", target: taskId, outcome: "ok", ip, detail: { text } });
            return sendJson(res, 202, { task });
          }
          if (sub === "retry" && method === "POST") {
            requireRole(actor, "operator");
            await readJsonBody(req).catch(() => ({}));
            const task = executor.retry(taskId);
            audit?.record({ actor, action: "task.retry", target: taskId, outcome: "ok", ip });
            return sendJson(res, 202, { task });
          }
          if (sub === "cancel" && method === "POST") {
            requireRole(actor, "operator");
            await readJsonBody(req).catch(() => ({}));
            const task = await executor.cancel(taskId);
            audit?.record({ actor, action: "task.cancel", target: taskId, outcome: "ok", ip });
            return sendJson(res, 200, { task });
          }
          if (sub === "interrupt" && method === "POST") {
            requireRole(actor, "operator");
            await readJsonBody(req).catch(() => ({}));
            const result = await executor.interrupt(taskId);
            audit?.record({ actor, action: "task.interrupt", target: taskId, outcome: "ok", ip });
            return sendJson(res, 200, { interrupted: result?.interrupted ?? true });
          }
          throw notFound("Route");
        }

        if (pathname === "/api/events" && method === "GET") {
          requireRole(actor, "viewer");
          return streamEvents(req, res, url);
        }

        if (pathname === "/api/sessions" && method === "GET") {
          requireRole(actor, "viewer");
          const limit = Number.parseInt(url.searchParams.get("limit") ?? "50", 10);
          const safeLimit = Number.isInteger(limit) ? Math.min(Math.max(limit, 1), 200) : 50;
          const sessions = await client.listSessions(safeLimit);
          let active = {};
          try {
            active = await client.activeSessions();
          } catch {}
          return sendJson(res, 200, { sessions, active });
        }

        if (pathname === "/api/sessions" && method === "POST") {
          requireRole(actor, "operator");
          const body = await readJsonBody(req);
          if (typeof body !== "object" || body === null || Array.isArray(body)) throw badRequest("Body must be an object");
          for (const key of Object.keys(body)) {
            if (!["title", "workspace", "agent", "model"].includes(key)) throw badRequest(`Unknown field "${key}"`);
          }
          if (body.title !== undefined && (typeof body.title !== "string" || body.title.length > LIMITS.title)) throw badRequest("title must be a string <= 200 chars");
          if (body.workspace !== undefined && body.workspace !== null) {
            if (typeof body.workspace !== "string") throw badRequest("workspace must be a string");
            assertWorkspaceUsable(body.workspace, config.workspaceRoots);
          }
          if (body.agent !== undefined && body.agent !== null && (typeof body.agent !== "string" || body.agent.length > LIMITS.agentName)) {
            throw badRequest(`agent must be a string <= ${LIMITS.agentName} chars`);
          }
          const model = body.model !== undefined && body.model !== null ? validateModel(body.model) : undefined;
          const session = await client.createSession({ title: body.title, workspace: body.workspace ?? undefined, agent: body.agent ?? undefined, model });
          audit?.record({ actor, action: "session.create", target: session.id, outcome: "ok", ip });
          return sendJson(res, 201, { session });
        }

        const sessionMatch = pathname.match(/^\/api\/sessions\/([^/]+)(?:\/(.+))?$/);
        if (sessionMatch) {
          const sessionID = decodePathParam(sessionMatch[1]);
          const sub = sessionMatch[2] ?? "";
          if (sub === "" && method === "GET") {
            requireRole(actor, "viewer");
            return sendJson(res, 200, { session: await client.getSession(sessionID) });
          }
          if (sub === "" && method === "DELETE") {
            requireRole(actor, "admin");
            await client.deleteSession(sessionID);
            audit?.record({ actor, action: "session.delete", target: sessionID, outcome: "ok", ip });
            res.writeHead(204);
            return res.end();
          }
          if (sub === "prompt" && method === "POST") {
            requireRole(actor, "operator");
            const { text } = validateInstruction(await readJsonBody(req));
            const queued = await client.prompt(sessionID, text);
            audit?.record({ actor, action: "session.prompt", target: sessionID, outcome: "ok", ip, detail: { text } });
            return sendJson(res, 202, { queued });
          }
          if (sub === "interrupt" && method === "POST") {
            requireRole(actor, "operator");
            await readJsonBody(req).catch(() => ({}));
            const result = await client.interrupt(sessionID);
            audit?.record({ actor, action: "session.interrupt", target: sessionID, outcome: "ok", ip });
            return sendJson(res, 200, { interrupted: result?.interrupted ?? true });
          }
          if (sub === "messages" && method === "GET") {
            requireRole(actor, "viewer");
            return sendJson(res, 200, { messages: await client.listMessages(sessionID, { limit: 200 }) });
          }
          throw notFound("Route");
        }

        if (pathname === "/api/files/roots" && method === "GET") {
          requireRole(actor, "viewer");
          const taskId = url.searchParams.get("taskId");
          const task = taskId ? store.require(taskId) : undefined;
          return sendJson(res, 200, { roots: fileService.roots(task) });
        }

        if (pathname === "/api/files/list" && method === "GET") {
          requireRole(actor, "viewer");
          const taskId = url.searchParams.get("taskId");
          const task = taskId ? store.require(taskId) : undefined;
          try {
            return sendJson(res, 200, fileService.list(url.searchParams.get("path") ?? ".", task));
          } catch (err) {
            if (err?.code === "file_access_denied") audit?.record({ actor, action: "file.list", target: url.searchParams.get("path"), outcome: "denied", ip });
            throw err;
          }
        }

        if (pathname === "/api/files/read" && method === "GET") {
          requireRole(actor, "viewer");
          const taskId = url.searchParams.get("taskId");
          const task = taskId ? store.require(taskId) : undefined;
          try {
            const result = fileService.read(url.searchParams.get("path") ?? "", task);
            audit?.record({ actor, action: "file.read", target: result.path, outcome: "ok", ip, detail: { size: result.size } });
            return sendJson(res, 200, result);
          } catch (err) {
            if (err?.code === "file_access_denied") audit?.record({ actor, action: "file.read", target: url.searchParams.get("path"), outcome: "denied", ip });
            throw err;
          }
        }

        if (pathname === "/api/sse-ticket" && method === "POST") {
          requireRole(actor, "viewer");
          await readJsonBody(req).catch(() => ({}));
          const issued = issueSseTicket(actor);
          audit?.record({ actor, action: "sse.ticket.issue", target: null, outcome: "ok", ip });
          return sendJson(res, 200, issued);
        }

        if (pathname === "/api/audit" && method === "GET") {
          requireRole(actor, "admin");
          const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "200", 10);
          const limit = Number.isInteger(limitRaw) ? Math.min(Math.max(limitRaw, 1), 1000) : 200;
          return sendJson(res, 200, { entries: audit.read({ limit }) });
        }

        if (pathname === "/api/config" && method === "GET") {
          requireRole(actor, "admin");
          return sendJson(res, 200, {
            config: {
              host: config.host,
              port: config.port,
              dataDir: config.dataDir,
              maxConcurrent: config.maxConcurrent,
              taskTimeoutMs: config.taskTimeoutMs,
              maxFileBytes: config.maxFileBytes,
              fileRoots: config.fileRoots,
              workspaceRoots: config.workspaceRoots,
              tokenRoles: config.tokens.map((t) => ({ role: t.role, keyId: t.keyId })),
              defaultAgent: config.defaultAgent ?? null,
              defaultModel: config.defaultModel ?? null,
              screenshot: config.screenshot
                ? { enabled: config.screenshot.enabled, timeoutMs: config.screenshot.timeoutMs, maxBytes: config.screenshot.maxBytes }
                : null,
              opencode: { baseUrl: config.opencode.mock ? "fake://opencode (mock)" : config.opencode.baseUrl },
            },
          });
        }

        if (pathname === "/api/openapi.json" && method === "GET") {
          requireRole(actor, "viewer");
          return sendJson(res, 200, OPENAPI);
        }

        throw notFound("Route");
      }

      throw notFound("Route");
    } catch (err) {
      if (res.headersSent || res.writableEnded) return;
      sendApiError(res, err);
    }
  }

  const server = http.createServer((req, res) => {
    void handle(req, res);
  });

  return {
    server,
    handle,
    async start() {
      executor.start();
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(config.port, config.host, resolve);
      });
      return { host: config.host, port: server.address().port };
    },
    async close() {
      executor.stop();
      // Bounded drain: give in-flight dispatches a brief chance to reach a
      // terminal state and persist it before the store flush. Anything
      // still running after the bound is recovered as interrupted on the
      // next boot (at-least-once), never silently dropped.
      try {
        await executor?.whenIdle?.(3000);
      } catch {}
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      store.flush();
    },
  };
}

const TASK = { $ref: "#/components/schemas/Task" };
export const OPENAPI = {
  openapi: "3.1.0",
  info: { title: "AJAX Bridge API", version: SERVER_VERSION, description: "AI-to-Developer Communication Bridge (ChatGPT <-> OpenCode). Bearer token auth: Authorization: Bearer <token> or X-API-Key. Roles: viewer < operator < admin." },
  paths: {
    "/health": { get: { summary: "Minimal public health", responses: { 200: { description: "OK" } } } },
    "/api/health?detail=1": { get: { summary: "Detailed health (auth required for detail)", responses: { 200: { description: "Health + OpenCode ping + counts" } } } },
    "/api/tasks": {
      post: { summary: "Create task (operator+)", requestBody: { content: { "application/json": { schema: { $ref: "#/components/schemas/CreateTask" } } } }, responses: { 201: { description: "Created" } } },
      get: { summary: "List tasks (viewer+). Query: status, limit, offset", responses: { 200: { description: "Task list" } } },
    },
    "/api/tasks/{id}": {
      get: { summary: "Get task (viewer+)", responses: { 200: { description: "Task", content: { "application/json": { schema: { task: TASK } } } } } },
      delete: { summary: "Delete terminal task (admin)", responses: { 200: { description: "Deleted" } } },
    },
    "/api/tasks/{id}/result": { get: { summary: "Get execution result (viewer+)", responses: { 200: { description: "Result" } } } },
    "/api/tasks/{id}/instructions": { post: { summary: "Send follow-up instruction on same session (operator+)", responses: { 202: { description: "Queued" } } } },
    "/api/tasks/{id}/retry": { post: { summary: "Retry failed/cancelled task (operator+)", responses: { 202: { description: "Re-queued" } } } },
    "/api/tasks/{id}/cancel": { post: { summary: "Cancel task (operator+)", responses: { 200: { description: "Cancelled" } } } },
    "/api/tasks/{id}/interrupt": { post: { summary: "Interrupt running OpenCode session (operator+)", responses: { 200: { description: "Interrupt result" } } } },
    "/api/tasks/{id}/events": { get: { summary: "SSE stream of task events (viewer+; Authorization header or ?ticket= from POST /api/sse-ticket; Last-Event-ID replay)", responses: { 200: { description: "text/event-stream" } } } },
    "/api/events": { get: { summary: "SSE stream of all events (viewer+; header or ?ticket=)", responses: { 200: { description: "text/event-stream" } } } },
    "/api/sse-ticket": { post: { summary: "Issue a short-lived (5 min) SSE ticket for EventSource clients (viewer+). API tokens must never be placed in URLs.", responses: { 200: { description: "Ticket" } } } },
    "/api/dashboard/bootstrap": { post: { summary: "Local dashboard auto sign-in (loopback-bound server + loopback client + same-origin only): exchanges the server-configured operator credential for an HttpOnly session cookie. Never returns any secret. Requires X-AJAX-Dashboard: 1 header and a loopback Origin.", responses: { 200: { description: "Session cookie issued", }, 403: { description: "Unavailable on this server" } } } },
    "/api/dashboard/session": { get: { summary: "Report whether the request carries a valid dashboard session cookie (or dev-insecure admin). Renews the session expiry.", responses: { 200: { description: "Authenticated" } } } },
    "/api/dashboard/logout": { post: { summary: "Revoke the dashboard session cookie. Requires X-AJAX-Dashboard: 1 header.", responses: { 200: { description: "Signed out" } } } },
    "/api/tasks/summary": { get: { summary: "Task counts by status (viewer+)", responses: { 200: { description: "Counts" } } } },
    "/api/sessions": {
      get: { summary: "List OpenCode sessions (viewer+)", responses: { 200: { description: "Sessions" } } },
      post: { summary: "Create standalone OpenCode session (operator+)", responses: { 201: { description: "Session" } } },
    },
    "/api/sessions/{id}/prompt": { post: { summary: "Prompt a session directly (operator+)", responses: { 202: { description: "Queued" } } } },
    "/api/sessions/{id}/interrupt": { post: { summary: "Interrupt a session (operator+)", responses: { 200: { description: "Result" } } } },
    "/api/sessions/{id}/messages": { get: { summary: "List session messages (viewer+)", responses: { 200: { description: "Messages" } } } },
    "/api/files/roots": { get: { summary: "Permitted file roots (viewer+)", responses: { 200: { description: "Roots" } } } },
    "/api/files/list?path=&taskId=": { get: { summary: "List permitted directory (viewer+)", responses: { 200: { description: "Entries" } } } },
    "/api/files/read?path=&taskId=": { get: { summary: "Read permitted file (viewer+)", responses: { 200: { description: "Content (utf8 or base64)" } } } },
    "/api/audit": { get: { summary: "Audit log, newest first (admin)", responses: { 200: { description: "Entries" } } } },
    "/api/config": { get: { summary: "Safe config summary, no secrets (admin)", responses: { 200: { description: "Config" } } } },
    "/mcp": {
      post: { summary: "Remote MCP endpoint: JSON-RPC 2.0 (initialize, tools/list, tools/call, ping). This is the ChatGPT-facing boundary; expose it only over HTTPS via operator-run tunnel/proxy.", responses: { 200: { description: "JSON-RPC response" } } },
      get: { summary: "Stateless endpoint: GET returns 405 (no standalone SSE stream)", responses: { 405: { description: "Method not allowed" } } },
    },
  },
  components: {
    schemas: {
      CreateTask: { type: "object", required: ["title", "instruction"], properties: { title: { type: "string" }, instruction: { type: "string" }, workspace: { type: "string" }, agent: { type: "string" }, model: { type: "object" }, timeoutMs: { type: "integer" }, maxAttempts: { type: "integer" }, metadata: { type: "object" }, idempotencyKey: { type: "string" } } },
      Task: { type: "object", description: "See GET /api/tasks/{id} for the full shape: id, title, instruction, status, workspace, agent, model, sessionID, attempts, result, error, history, timestamps." },
    },
  },
};
