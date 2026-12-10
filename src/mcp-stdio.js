#!/usr/bin/env node
/**
 * Stdio MCP front-end (`ajax-mcp`).
 * Forwards each JSON-RPC message to the AJAX HTTP MCP endpoint using a
 * bearer token from the environment, so local MCP hosts (OpenCode, Claude
 * Code, ...) get the exact same tools as the remote ChatGPT boundary.
 *
 * Env: AJAX_BASE_URL (default http://127.0.0.1:8787),
 *      AJAX_API_TOKEN (or AJAX_OPERATOR_TOKEN / AJAX_ADMIN_TOKEN / AJAX_VIEWER_TOKEN)
 */
import readline from "node:readline";
import path from "node:path";
import { loadEnvFile, PROJECT_ROOT } from "./config.js";

loadEnvFile(path.join(PROJECT_ROOT, ".env.local"));
loadEnvFile(path.join(PROJECT_ROOT, ".env"));

const BASE_URL = (process.env.AJAX_BASE_URL ?? "http://127.0.0.1:8787").replace(/\/+$/, "");
const TOKEN =
  process.env.AJAX_API_TOKEN ??
  process.env.AJAX_OPERATOR_TOKEN ??
  process.env.AJAX_ADMIN_TOKEN ??
  process.env.AJAX_VIEWER_TOKEN ??
  "";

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
  const isNotification = !Array.isArray(message) && message.id === undefined;
  try {
    const response = await forward(message);
    if (response) process.stdout.write(JSON.stringify(response) + "\n");
  } catch (err) {
    console.error(`ajax-mcp: failed to reach AJAX at ${BASE_URL}: ${err.message}`);
    if (!isNotification) {
      process.stdout.write(
        JSON.stringify({ jsonrpc: "2.0", id: message.id ?? null, error: { code: -32603, message: `AJAX server unreachable at ${BASE_URL}. Start it with: npm start` } }) + "\n"
      );
    }
  }
}
