import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadConfig, PROJECT_ROOT } from "../src/config.js";
import { buildRuntime } from "../src/runtime.js";

export const TOKENS = {
  admin: "admin-token-123456789",
  operator: "operator-token-123456",
  viewer: "viewer-token-1234567",
};

export async function makeTmpDir(t, prefix = "ajax-test-") {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });
  return dir;
}

export function testConfig(overrides = {}) {
  const env = {
    AJAX_HOST: "127.0.0.1",
    AJAX_PORT: "18787",
    AJAX_ADMIN_TOKEN: TOKENS.admin,
    AJAX_OPERATOR_TOKEN: TOKENS.operator,
    AJAX_VIEWER_TOKEN: TOKENS.viewer,
    AJAX_MOCK_OPENCODE: "1",
    OPENCODE_BASE_URL: "auto",
    ...overrides.env,
  };
  const config = loadConfig({ env, rootDir: PROJECT_ROOT });
  Object.assign(config, overrides.config ?? {});
  return config;
}

/** Runtime with fake OpenCode, real HTTP on an ephemeral port. */
export async function makeServer(t, overrides = {}) {
  const tmp = await makeTmpDir(t);
  const dataDir = path.join(tmp, "data");
  const config = testConfig({ env: { AJAX_DATA_DIR: dataDir, AJAX_FILE_ROOTS: tmp, ...(overrides.env ?? {}) } });
  config.port = 0; // ephemeral
  const runtime = buildRuntime(config, {
    screenshotService: overrides.screenshotService ?? null,
    screenshotCaptureFn: overrides.screenshotCaptureFn ?? null,
  });
  runtime.executor.retryBaseMs = overrides.retryBaseMs ?? 10;
  const { port } = await runtime.app.start();
  runtime.baseUrl = `http://127.0.0.1:${port}`;
  t.after(async () => {
    await runtime.app.close();
  });
  return { ...runtime, tmp, dataDir, config };
}

export async function api(baseUrl, pathName, { token, method = "GET", body } = {}) {
  const res = await fetch(`${baseUrl}${pathName}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return { status: res.status, json, headers: res.headers };
}

export async function waitFor(predicate, { timeoutMs = 8000, intervalMs = 20 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await predicate();
    if (last) return last;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`waitFor timed out after ${timeoutMs}ms (last: ${JSON.stringify(last)?.slice(0, 300)})`);
}
