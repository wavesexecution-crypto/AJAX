#!/usr/bin/env node
/**
 * Stdio MCP front-end (`ajax-mcp`) — registered in OpenCode as the `ajax`
 * MCP server. The handshake (initialize/ping/tools/list) is answered locally
 * so OpenCode always sees a connected server; tools/call is forwarded to the
 * AJAX backend's HTTP MCP endpoint, so there is exactly one implementation
 * of every tool. If the backend is not running and the base URL is loopback,
 * it is started once (detached, hidden) on first use.
 *
 * Env: AJAX_BASE_URL (or AJAX_HOST/AJAX_PORT from .env.local),
 *      AJAX_API_TOKEN (or AJAX_OPERATOR_TOKEN / AJAX_ADMIN_TOKEN / AJAX_VIEWER_TOKEN)
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import readline from "node:readline";
import path from "node:path";
import { loadEnvFile, PROJECT_ROOT } from "./config.js";
import { MCP_PROTOCOL_VERSIONS, SERVER_NAME, SERVER_VERSION, TOOLS } from "./mcp.js";

loadEnvFile(path.join(PROJECT_ROOT, ".env.local"));
loadEnvFile(path.join(PROJECT_ROOT, ".env"));

function defaultBaseUrl() {
  const hostRaw = String(process.env.AJAX_HOST ?? "127.0.0.1").trim() || "127.0.0.1";
  const host = hostRaw === "0.0.0.0" || hostRaw === "::" ? "127.0.0.1" : hostRaw;
  const port = String(process.env.AJAX_PORT ?? "8787").trim() || "8787";
  return `http://${host}:${port}`;
}

const BASE_URL = (process.env.AJAX_BASE_URL ?? defaultBaseUrl()).replace(/\/+$/, "");
const TOKEN =
  process.env.AJAX_API_TOKEN ??
  process.env.AJAX_OPERATOR_TOKEN ??
  process.env.AJAX_ADMIN_TOKEN ??
  process.env.AJAX_VIEWER_TOKEN ??
  "";
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function healthOk() {
  try {
    const res = await fetch(`${BASE_URL}/health`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return false;
    const json = await res.json().catch(() => null);
    return json?.service === SERVER_NAME;
  } catch {
    return false;
  }
}

let ensurePromise = null;
function ensureBackend() {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      if (await healthOk()) return true;
      let url;
      try {
        url = new URL(BASE_URL);
      } catch {
        return false;
      }
      if (!LOOPBACK_HOSTS.has(url.hostname)) return false;
      try {
        const logsDir = path.join(PROJECT_ROOT, "logs");
        fs.mkdirSync(logsDir, { recursive: true });
        const out = fs.openSync(path.join(logsDir, "ajax-serve.log"), "a");
        const childEnv = { ...process.env, AJAX_HOST: "127.0.0.1" };
        if (url.port) childEnv.AJAX_PORT = url.port;
        const child = spawn(process.execPath, [path.join(PROJECT_ROOT, "src", "cli.js"), "serve"], {
          cwd: PROJECT_ROOT,
          detached: true,
          windowsHide: true,
          stdio: ["ignore", out, out],
          env: childEnv,
        });
        child.unref();
        console.error(`ajax-mcp: started AJAX backend (pid ${child.pid}) at ${BASE_URL}`);
      } catch (err) {
        console.error(`ajax-mcp: could not auto-start AJAX backend: ${err.message}`);
        return false;
      }
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        if (await healthOk()) return true;
        await sleep(300);
      }
      return false;
    })();
  }
  return ensurePromise;
}

async function forward(message) {
  const res = await fetch(`${BASE_URL}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(120000),
  });
  const text = await res.text();
  if (res.status === 202) return null;
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`AJAX /mcp returned non-JSON (HTTP ${res.status})`);
  }
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}
function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

/** Handshake + tool discovery answered locally; returns null for notifications. */
function handleLocal(message) {
  switch (message.method) {
    case "initialize": {
      const requested = message.params?.protocolVersion;
      const protocolVersion = MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : "2025-03-26";
      return rpcResult(message.id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        instructions:
          "AJAX bridges this OpenCode session and ChatGPT. Use ajax_create_task to queue work, ajax_get_result/ajax_list_events to collect results, and ajax_send_instruction to continue the loop on the same session.",
      });
    }
    case "ping":
      return rpcResult(message.id, {});
    case "tools/list":
      return rpcResult(message.id, {
        tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      });
    default:
      return undefined; // not handled locally
  }
}

async function handleMessage(message) {
  if (Array.isArray(message)) {
    const responses = [];
    for (const item of message) {
      const out = await handleMessage(item);
      if (out) responses.push(out);
    }
    return responses.length ? responses : null;
  }
  if (!message || typeof message !== "object" || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return rpcError(message?.id ?? null, -32600, "Invalid Request: expected JSON-RPC 2.0 object with method");
  }
  const isNotification = message.id === undefined;
  if (message.method.startsWith("notifications/")) return null;
  const local = handleLocal(message);
  if (local !== undefined) return local;
  if (message.method === "tools/call") {
    await ensureBackend();
    try {
      return await forward(message);
    } catch (err) {
      console.error(`ajax-mcp: tools/call failed via ${BASE_URL}: ${err.message}`);
      if (isNotification) return null;
      return rpcError(message.id, -32603, `AJAX backend unreachable at ${BASE_URL} (auto-start attempted). Start it with the AJAX command or: node ${path.join(PROJECT_ROOT, "src", "cli.js")} serve`);
    }
  }
  if (isNotification) return null;
  return rpcError(message.id, -32601, `Method not found: ${message.method}`);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });

for await (const line of rl) {
  const trimmed = line.trim();
  if (!trimmed) continue;
  let message;
  try {
    message = JSON.parse(trimmed);
  } catch {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
    continue;
  }
  const response = await handleMessage(message);
  if (response) process.stdout.write(JSON.stringify(response) + "\n");
}
