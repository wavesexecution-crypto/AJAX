import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashToken, keyIdFor } from "./auth.js";
import { configError } from "./errors.js";

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

export function isLoopbackHost(host) {
  return LOOPBACK.has(String(host).toLowerCase());
}

/** Minimal .env parser: KEY=value lines, `#` comments, optional quotes. Existing env wins. */
export function loadEnvFile(filePath, env = process.env) {
  let text;
  try {
    text = fs.readFileSync(filePath, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key && env[key] === undefined) env[key] = value;
  }
}

function parsePort(v, issues) {
  const n = Number(v ?? 8787);
  if (!Number.isInteger(n) || n < 1 || n > 65535) issues.push("AJAX_PORT must be an integer between 1 and 65535");
  return n;
}

function parsePositiveInt(v, fallback, name, issues) {
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) issues.push(`${name} must be a positive integer`);
  return n;
}

function parsePathList(v) {
  if (!v) return [];
  return String(v)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => path.resolve(s));
}

function collectTokens(env, issues) {
  const definitions = [
    ["admin", env.AJAX_ADMIN_TOKEN],
    ["operator", env.AJAX_OPERATOR_TOKEN],
    ["viewer", env.AJAX_VIEWER_TOKEN],
  ];
  const tokens = [];
  for (const [role, value] of definitions) {
    if (!value) continue;
    if (value.length < 16) issues.push(`AJAX_${role.toUpperCase()}_TOKEN must be at least 16 characters`);
    const hash = hashToken(value);
    tokens.push({ role, keyId: keyIdFor(role, hash), hash });
  }
  return tokens;
}

/**
 * Build validated config. Throws configError listing every problem found.
 * opts: { env, rootDir, allowMissingTokensInDev }
 */
export function loadConfig(opts = {}) {
  const env = opts.env ?? process.env;
  const rootDir = opts.rootDir ?? PROJECT_ROOT;
  if (!opts.env) {
    loadEnvFile(path.join(rootDir, ".env.local"), env);
    loadEnvFile(path.join(rootDir, ".env"), env);
  }
  const issues = [];
  const host = String(env.AJAX_HOST ?? "127.0.0.1").trim() || "127.0.0.1";
  const port = parsePort(env.AJAX_PORT, issues);
  const allowRemote = env.AJAX_ALLOW_REMOTE === "1";

  if (!isLoopbackHost(host) && !allowRemote) {
    issues.push(`AJAX_HOST=${host} is not loopback. Set AJAX_ALLOW_REMOTE=1 to expose AJAX remotely (see docs/SECURITY.md).`);
  }

  const tokens = collectTokens(env, issues);
  const insecureDev = env.AJAX_ALLOW_INSECURE_DEV === "1";
  if (tokens.length === 0 && !insecureDev && !opts.allowMissingTokensInDev) {
    issues.push(
      "No API tokens configured. Run `npm run init` to generate .env.local, or set AJAX_ADMIN_TOKEN / AJAX_OPERATOR_TOKEN / AJAX_VIEWER_TOKEN (16+ chars)."
    );
  }
  if (tokens.length === 0 && insecureDev && !isLoopbackHost(host)) {
    issues.push("AJAX_ALLOW_INSECURE_DEV=1 is only permitted on loopback hosts.");
  }

  const dataDirRaw = String(env.AJAX_DATA_DIR ?? "data").trim() || "data";
  const dataDir = path.isAbsolute(dataDirRaw) ? dataDirRaw : path.resolve(rootDir, dataDirRaw);

  const opencodeBaseUrl = String(env.OPENCODE_BASE_URL ?? "auto").trim() || "auto";
  if (opencodeBaseUrl !== "auto") {
    try {
      const u = new URL(opencodeBaseUrl);
      if (!["http:", "https:"].includes(u.protocol)) issues.push("OPENCODE_BASE_URL must be an http(s) URL or 'auto'");
    } catch {
      issues.push("OPENCODE_BASE_URL must be an http(s) URL or 'auto'");
    }
  }

  // Parse numeric settings before the issues check so invalid values fail closed.
  const maxConcurrent = parsePositiveInt(env.AJAX_MAX_CONCURRENT, 2, "AJAX_MAX_CONCURRENT", issues);
  const taskTimeoutMs = parsePositiveInt(env.AJAX_TASK_TIMEOUT_MS, 1800000, "AJAX_TASK_TIMEOUT_MS", issues);
  const maxFileBytes = parsePositiveInt(env.AJAX_MAX_FILE_BYTES, 1048576, "AJAX_MAX_FILE_BYTES", issues);

  if (issues.length > 0) throw configError("Invalid AJAX configuration", issues);

  return {
    rootDir,
    host,
    port,
    allowRemote,
    insecureDev,
    tokens,
    dataDir,
    maxConcurrent,
    taskTimeoutMs,
    maxFileBytes,
    fileRoots: parsePathList(env.AJAX_FILE_ROOTS),
    workspaceRoots: parsePathList(env.AJAX_WORKSPACE_ROOTS),
    opencode: {
      baseUrl: opencodeBaseUrl,
      // Server side reads OPENCODE_SERVER_PASSWORD; the CLI client side uses OPENCODE_PASSWORD. Accept both.
      password: env.OPENCODE_SERVER_PASSWORD || env.OPENCODE_PASSWORD || "",
      mock: env.AJAX_MOCK_OPENCODE === "1",
    },
  };
}
