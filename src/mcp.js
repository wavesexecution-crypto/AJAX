import { requireRole } from "./auth.js";
import { validateCreateTask, validateInstruction, validatePagination, validateScreenshotArgs, validateStatusFilter } from "./validate.js";
import { LIMITS } from "./validate.js";
import path from "node:path";
import fs from "node:fs";
import { AjaxError, badRequest, forbidden } from "./errors.js";

export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
export const MCP_DEFAULT_PROTOCOL_VERSION = "2025-11-25";
export const SERVER_NAME = "ajax-bridge";
export const SERVER_VERSION = "0.1.0";

const MODEL_SCHEMA = {
  type: "object",
  properties: {
    id: { type: "string", description: "Model id in OpenCode (e.g. as shown by `opencode models`)" },
    providerID: { type: "string", description: "Provider id in OpenCode" },
    variant: { type: "string" },
  },
  required: ["id", "providerID"],
  additionalProperties: false,
};

export function workspaceAllowed(workspace, workspaceRoots) {
  if (!workspace || workspaceRoots.length === 0) return true;
  const norm = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  const w = norm(path.resolve(workspace));
  return workspaceRoots.some((r) => {
    const root = norm(path.resolve(r));
    return w === root || w.startsWith(root + path.sep);
  });
}

export function assertWorkspaceUsable(workspace, workspaceRoots) {
  if (!workspace) return;
  if (!workspaceAllowed(workspace, workspaceRoots)) {
    throw forbidden("Workspace is outside AJAX_WORKSPACE_ROOTS");
  }
  let stat;
  try {
    stat = fs.statSync(workspace);
  } catch {
    throw badRequest(`Workspace does not exist: ${workspace}`);
  }
  if (!stat.isDirectory()) throw badRequest(`Workspace is not a directory: ${workspace}`);
}

export const TOOLS = [
  {
    name: "ajax_health",
    description: "Check AJAX server health and OpenCode reachability.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    role: "viewer",
  },
  {
    name: "ajax_create_task",
    description:
      "Create a task and queue it for execution in a new (or reused) OpenCode session. Returns the task with its unique id.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: LIMITS.title },
        instruction: { type: "string", maxLength: LIMITS.instruction, description: "Full instruction for OpenCode" },
        workspace: { type: "string", description: "Absolute path of the directory OpenCode should work in" },
        agent: { type: "string", description: "Optional OpenCode agent id; omit to use the AJAX AJAX_DEFAULT_AGENT default if configured, otherwise OpenCode's configured default" },
        model: MODEL_SCHEMA,
        timeoutMs: { type: "integer", minimum: 1000, maximum: 7200000 },
        maxAttempts: { type: "integer", minimum: 1, maximum: 10 },
        metadata: { type: "object", description: "Opaque JSON object stored with the task (max 8 KB serialized)" },
        idempotencyKey: { type: "string", description: "Re-submitting with the same key returns the original task instead of a duplicate" },
      },
      required: ["title", "instruction"],
      additionalProperties: false,
    },
    role: "operator",
  },
  {
    name: "ajax_list_tasks",
    description: "List tasks, newest first. Optionally filter by status.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["queued", "running", "succeeded", "failed", "cancelled"] },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 50 },
        offset: { type: "integer", minimum: 0, default: 0 },
      },
      additionalProperties: false,
    },
    role: "viewer",
  },
  {
    name: "ajax_get_task",
    description: "Get full task details including history, prompts and (when finished) the result.",
    inputSchema: {
      type: "object",
      properties: { taskId: { type: "string" } },
      required: ["taskId"],
      additionalProperties: false,
    },
    role: "viewer",
  },
  {
    name: "ajax_get_result",
    description: "Get a task's execution result (assistant text and tool summary) or its error.",
    inputSchema: {
      type: "object",
      properties: { taskId: { type: "string" } },
      required: ["taskId"],
      additionalProperties: false,
    },
    role: "viewer",
  },
  {
    name: "ajax_send_instruction",
    description:
      "Send a follow-up instruction for a finished task. It runs on the same OpenCode session (context preserved).",
    inputSchema: {
      type: "object",
      properties: { taskId: { type: "string" }, text: { type: "string", maxLength: LIMITS.instructionFollowUp } },
      required: ["taskId", "text"],
      additionalProperties: false,
    },
    role: "operator",
  },
  {
    name: "ajax_retry_task",
    description: "Re-queue a failed or cancelled task (re-sends the last prompt).",
    inputSchema: {
      type: "object",
      properties: { taskId: { type: "string" } },
      required: ["taskId"],
      additionalProperties: false,
    },
    role: "operator",
  },
  {
    name: "ajax_cancel_task",
    description: "Cancel a queued task, or interrupt a running OpenCode session and mark the task cancelled.",
    inputSchema: {
      type: "object",
      properties: { taskId: { type: "string" } },
      required: ["taskId"],
      additionalProperties: false,
    },
    role: "operator",
  },
  {
    name: "ajax_list_events",
    description: "Read task events (newest last). Use afterSeq from a previous call to poll incrementally.",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "Optional: only events for this task" },
        afterSeq: { type: "integer", minimum: 0, default: 0 },
        limit: { type: "integer", minimum: 1, maximum: 500, default: 100 },
      },
      additionalProperties: false,
    },
    role: "viewer",
  },
  {
    name: "ajax_list_sessions",
    description: "List OpenCode sessions visible to AJAX (may be empty/project-scoped depending on the server).",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    role: "viewer",
  },
  {
    name: "ajax_get_system_status",
    description:
      "Combined status: AJAX bridge health, OpenCode reachability, task counts by status, and active OpenCode session count. Use this to confirm the whole bridge is up before submitting work.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    role: "viewer",
  },
  {
    name: "ajax_list_files",
    description: "List a directory AJAX is permitted to read (task workspace or configured file roots).",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Absolute path, or relative to a permitted root / the task workspace" },
        taskId: { type: "string", description: "Optional task whose workspace permits the path" },
      },
      additionalProperties: false,
    },
    role: "viewer",
  },
  {
    name: "ajax_read_file",
    description: "Read a permitted text/binary file (JSON text, or base64 with encoding flag). Credential-like files are denied.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        taskId: { type: "string" },
      },
      required: ["path"],
      additionalProperties: false,
    },
    role: "viewer",
  },
  {
    name: "ajax_screenshot_desktop",
    description:
      "Take a screenshot of the user's desktop on the machine running AJAX (Awayeyes capture: mss, Pillow fallback) and return it as an MCP image content block. ONLY call this when the user has explicitly asked for a desktop screenshot in this conversation. Never call it periodically, in the background, or without that explicit request. Returns image metadata in structuredContent; the image itself is in the image content block. Operator role required; no image is persisted or logged.",
    inputSchema: {
      type: "object",
      properties: {
        monitor: { type: "integer", minimum: 0, maximum: 16, default: 0, description: "Awayeyes monitor index; 0 = full virtual desktop, 1..N = physical monitors" },
        format: { type: "string", enum: ["jpeg", "jpg", "png"], default: "jpeg", description: "Image format; jpeg is smallest for tunnel transport, png is lossless" },
        jpegQuality: { type: "integer", minimum: 1, maximum: 100, default: 80, description: "JPEG quality (1-100); ignored for png" },
        maxWidth: { type: "integer", minimum: 1, maximum: 7680, description: "Optional downscale cap preserving aspect ratio" },
        maxHeight: { type: "integer", minimum: 1, maximum: 4320, description: "Optional downscale cap preserving aspect ratio" },
        region: {
          type: "object",
          description: "Optional sub-region to capture instead of the full monitor",
          properties: {
            x: { type: "integer", minimum: 0 },
            y: { type: "integer", minimum: 0 },
            width: { type: "integer", minimum: 1, maximum: 8000 },
            height: { type: "integer", minimum: 1, maximum: 4000 },
          },
          required: ["x", "y", "width", "height"],
          additionalProperties: false,
        },
      },
      additionalProperties: false,
    },
    role: "operator",
  },
];

// Tool metadata for remote clients (ChatGPT): human titles, safety
// annotations, and an explicit no-OAuth declaration (at the ChatGPT/tunnel
// boundary AJAX is reached with a locally injected static credential;
// per-tool AJAX role tokens still apply inside the backend).
const TOOL_TITLES = {
  ajax_health: "AJAX health check",
  ajax_create_task: "Create AJAX task",
  ajax_list_tasks: "List AJAX tasks",
  ajax_get_task: "Get AJAX task",
  ajax_get_result: "Get task result",
  ajax_send_instruction: "Send follow-up instruction",
  ajax_retry_task: "Retry task",
  ajax_cancel_task: "Cancel task",
  ajax_list_events: "List task events",
  ajax_list_sessions: "List OpenCode sessions",
  ajax_get_system_status: "AJAX system status",
  ajax_list_files: "List permitted files",
  ajax_read_file: "Read permitted file",
  ajax_screenshot_desktop: "Screenshot desktop",
};
const READ_ONLY_TOOLS = new Set([
  "ajax_health", "ajax_list_tasks", "ajax_get_task", "ajax_get_result",
  "ajax_list_events", "ajax_list_sessions", "ajax_get_system_status",
  "ajax_list_files", "ajax_read_file", "ajax_screenshot_desktop",
]);
for (const tool of TOOLS) {
  tool.title = TOOL_TITLES[tool.name] ?? tool.name;
  tool.annotations = {
    readOnlyHint: READ_ONLY_TOOLS.has(tool.name),
    destructiveHint: tool.name === "ajax_cancel_task",
    openWorldHint: false,
  };
  tool._meta = { securitySchemes: [{ type: "noauth" }] };
}

export function toolListEntry(t) {
  return {
    name: t.name,
    title: t.title,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: t.annotations,
    _meta: t._meta,
  };
}

const toolByName = new Map(TOOLS.map((t) => [t.name, t]));

export function createToolCallHandler(deps) {
  const { store, executor, events, fileService, client, config, audit, screenshotService } = deps;

  async function callTool(name, args, actor) {
    const tool = toolByName.get(name);
    if (!tool) throw badRequest(`Unknown tool: ${name}`);
    requireRole(actor, tool.role);
    const a = args ?? {};
    switch (name) {
      case "ajax_health": {
        const opencode = await client.ping();
        return { ajax: { status: "ok", service: SERVER_NAME, version: SERVER_VERSION }, opencode };
      }
      case "ajax_get_system_status": {
        const opencode = await client.ping();
        const tasks = {};
        for (const s of ["queued", "running", "succeeded", "failed", "cancelled"]) {
          tasks[s] = store.list({ status: s, limit: 1 }).total;
        }
        let activeSessions = null;
        try {
          const active = await client.activeSessions();
          activeSessions = active && typeof active === "object" ? Object.keys(active).length : null;
        } catch {}
        return {
          ajax: { status: "ok", service: SERVER_NAME, version: SERVER_VERSION, uptimeSeconds: Math.round(process.uptime()) },
          opencode,
          tasks,
          sessions: { active: activeSessions },
          executor: { maxConcurrent: config.maxConcurrent },
        };
      }
      case "ajax_create_task": {
        const input = validateCreateTask(a);
        assertWorkspaceUsable(input.workspace, config.workspaceRoots);
        const { task, deduplicated } = store.create({ ...input, createdBy: { role: actor.role, keyId: actor.keyId } });
        if (!deduplicated) {
          store.appendHistory(task, "task.created", "Task created via MCP");
          events.emit("task.created", { deduplicated, title: task.title }, task.id);
        }
        // Duplicates: no new history/event (an ambiguous retry must not look
        // like a fresh creation or spam the task timeline); the audit entry
        // below still records the deduplicated outcome.
        audit?.record({ actor, action: "task.create", target: task.id, outcome: deduplicated ? "deduplicated" : "ok", detail: { via: "mcp" } });
        if (!deduplicated) executor.enqueue(task.id);
        return { task, deduplicated };
      }
      case "ajax_list_tasks": {
        const { limit, offset } = validatePagination({ limit: a.limit !== undefined ? String(a.limit) : undefined, offset: a.offset !== undefined ? String(a.offset) : undefined });
        const status = validateStatusFilter(a.status !== undefined ? { status: a.status } : {});
        const { tasks, total } = store.list({ status, limit, offset });
        return { tasks, total, limit, offset };
      }
      case "ajax_get_task":
        return { task: store.require(a.taskId) };
      case "ajax_get_result": {
        const task = store.require(a.taskId);
        return { taskId: task.id, status: task.status, result: task.result, error: task.error, finishedAt: task.finishedAt };
      }
      case "ajax_send_instruction": {
        const { text } = validateInstruction({ text: a.text });
        const task = executor.sendInstruction(a.taskId, text);
        audit?.record({ actor, action: "task.instruction", target: task.id, outcome: "ok", detail: { text, via: "mcp" } });
        return { task };
      }
      case "ajax_retry_task":
        return { task: executor.retry(a.taskId) };
      case "ajax_cancel_task":
        return { task: await executor.cancel(a.taskId) };
      case "ajax_list_events": {
        const afterSeq = Number.isInteger(a.afterSeq) && a.afterSeq >= 0 ? a.afterSeq : 0;
        const limit = Number.isInteger(a.limit) ? Math.min(Math.max(a.limit, 1), 500) : 100;
        const win = typeof events.window === "function" ? events.window(afterSeq, a.taskId ?? undefined) : null;
        const all = win ? win.events : events.replay(afterSeq, a.taskId ?? undefined);
        return {
          events: all.slice(-limit),
          nextAfterSeq: all.length ? all[all.length - 1].seq : afterSeq,
          truncated: all.length > limit,
          gap: win ? win.gap : false,
        };
      }
      case "ajax_list_sessions": {
        const sessions = await client.listSessions(50);
        let active = {};
        try {
          active = await client.activeSessions();
        } catch {}
        return { sessions, active };
      }
      case "ajax_list_files": {
        const task = a.taskId ? store.require(a.taskId) : undefined;
        return fileService.list(a.path ?? ".", task);
      }
      case "ajax_read_file": {
        const task = a.taskId ? store.require(a.taskId) : undefined;
        const result = fileService.read(a.path, task);
        audit?.record({ actor, action: "file.read", target: result.path, outcome: "ok", detail: { size: result.size, via: "mcp" } });
        return result;
      }
      case "ajax_screenshot_desktop": {
        // Explicit-request-only, operator-gated (role enforced above before
        // any capture). The image bytes stay in memory: they are returned
        // only as the MCP image content block (see createMcpHandler) and
        // are never persisted, logged, or included in audit/structured text.
        const params = validateScreenshotArgs(a);
        if (!screenshotService) {
          throw new AjaxError(503, "screenshot_unavailable", "Desktop screenshot is unavailable on this AJAX server");
        }
        const shot = await screenshotService.capture(params);
        audit?.record({
          actor, action: "screenshot.desktop", target: null, outcome: "ok",
          detail: { via: "mcp", format: shot.format, width: shot.width, height: shot.height, sizeBytes: shot.sizeBytes, monitor: shot.monitor },
        });
        return {
          __mcpImage: { type: "image", data: shot.dataBase64, mimeType: shot.mimeType },
          screenshot: {
            width: shot.width,
            height: shot.height,
            format: shot.format,
            mimeType: shot.mimeType,
            sizeBytes: shot.sizeBytes,
            monitor: shot.monitor,
            region: params.region ?? null,
            capturedAt: shot.capturedAt,
          },
        };
      }
      default:
        throw badRequest(`Unknown tool: ${name}`);
    }
  }

  return callTool;
}

/**
 * Transport-agnostic MCP JSON-RPC handler.
 * Returns a response object, or null for notifications (no reply).
 */
export function createMcpHandler(deps) {
  const callTool = deps.callTool ?? createToolCallHandler(deps);
  const audit = deps.audit;

  return async function handleMcpMessage(message, actor) {
    if (!message || typeof message !== "object" || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return rpcError(message?.id ?? null, -32600, "Invalid Request: expected JSON-RPC 2.0 object with method");
    }
    const isNotification = message.id === undefined;
    try {
      switch (message.method) {
        case "initialize": {
          const requested = message.params?.protocolVersion;
          const protocolVersion = MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_DEFAULT_PROTOCOL_VERSION;
          return rpcResult(message.id, {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
            instructions:
              "AJAX bridges ChatGPT and a local OpenCode server. Create tasks with ajax_create_task, poll ajax_get_result/ajax_list_events, and continue the loop with ajax_send_instruction. ChatGPT reaches this endpoint only through a remote HTTPS MCP connection configured by the operator; it cannot reach a localhost URL directly. ajax_screenshot_desktop returns a desktop screenshot as an MCP image content block, but ONLY call it when the user explicitly asks for a screenshot in this conversation.",
          });
        }
        case "notifications/initialized":
        case "notifications/cancelled":
          return null;
        case "ping":
          return rpcResult(message.id, {});
        case "tools/list":
          return rpcResult(message.id, { tools: TOOLS.map(toolListEntry) });
        case "tools/call": {
          const params = message.params ?? {};
          const name = params.name;
          const args = params.arguments ?? {};
          if (typeof name !== "string") return rpcError(message.id, -32602, "Invalid params: tools/call requires a tool name");
          try {
            const payload = await callTool(name, args, actor);
            audit?.record({ actor, action: "mcp.tools/call", target: name, outcome: "ok" });
            if (payload && typeof payload === "object" && payload.__mcpImage) {
              // Image-producing tool (ajax_screenshot_desktop): emit a real
              // MCP image content block alongside a text block carrying only
              // the metadata. The base64 image is NOT duplicated into
              // structuredContent or the text block.
              const { __mcpImage, ...structured } = payload;
              return rpcResult(message.id, {
                content: [
                  { type: "text", text: JSON.stringify(structured) },
                  __mcpImage,
                ],
                structuredContent: structured,
                isError: false,
              });
            }
            return rpcResult(message.id, {
              content: [{ type: "text", text: JSON.stringify(payload) }],
              structuredContent: payload,
              isError: false,
            });
          } catch (err) {
            audit?.record({ actor, action: "mcp.tools/call", target: name, outcome: "error", detail: { error: String(err?.message ?? err).slice(0, 300) } });
            return rpcResult(message.id, {
              content: [{ type: "text", text: `${err?.code ?? "error"}: ${err?.message ?? String(err)}` }],
              isError: true,
            });
          }
        }
        default:
          if (isNotification) return null;
          return rpcError(message.id, -32601, `Method not found: ${message.method}`);
      }
    } catch (err) {
      if (isNotification) return null;
      return rpcError(message.id, -32603, `Internal error: ${String(err?.message ?? err).slice(0, 300)}`);
    }
  };
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}
function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}
