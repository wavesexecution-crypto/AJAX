#!/usr/bin/env node
/**
 * Minimal live end-to-end AJAX smoke test against a real OpenCode server.
 *
 * - Loads D:\AJAX\.env.local via the normal config path (tokens/passwords are
 *   used internally and never printed).
 * - Starts an ISOLATED AJAX instance (temp data dir, ephemeral port) wired to
 *   the configured OPENCODE_BASE_URL — the running production instance and its
 *   data are untouched.
 * - Creates a task with NO agent/model, so execution must go through the
 *   operator defaults (AJAX_DEFAULT_* in .env.local) instead of inheriting
 *   whatever ambient project-config default the workspace resolves to.
 * - Asserts the task succeeds, the OpenCode session was pinned to the
 *   configured default model, and the reply reproduces hello.txt exactly.
 *
 * Usage: node scripts/e2e-smoke.mjs   (exit 0 = verified)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, PROJECT_ROOT } from "../src/config.js";
import { buildRuntime } from "../src/runtime.js";

const DEMO_WS = path.join(PROJECT_ROOT, "examples", "demo-workspace");
const EXPECTED = fs.readFileSync(path.join(DEMO_WS, "hello.txt"), "utf8");

function envFileValue(name) {
  const file = path.join(PROJECT_ROOT, ".env.local");
  if (!fs.existsSync(file)) return null;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([^#=\s]+)\s*=\s*(.*)$/);
    if (m && m[1] === name) return m[2].trim().replace(/^["']|["']$/g, "");
  }
  return null;
}

async function main() {
  const config = loadConfig();
  if (config.opencode.mock) {
    console.error("REFUSING to run: AJAX_MOCK_OPENCODE=1 (fake client would not prove real execution)");
    process.exitCode = 2;
    return;
  }
  if (!config.defaultModel) {
    console.error("REFUSING to run: AJAX_DEFAULT_MODEL_ID/AJAX_DEFAULT_PROVIDER_ID not set in .env.local");
    process.exitCode = 2;
    return;
  }
  const token = envFileValue("AJAX_OPERATOR_TOKEN") || envFileValue("AJAX_ADMIN_TOKEN");
  if (!token) {
    console.error("REFUSING to run: no operator/admin token found in .env.local");
    process.exitCode = 2;
    return;
  }

  config.port = 0; // ephemeral
  config.dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ajax-e2e-"));
  const runtime = buildRuntime(config);
  const startedAt = Date.now();
  let exitCode = 1;
  try {
    const { port } = await runtime.app.start();
    const base = `http://127.0.0.1:${port}`;
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

    const createRes = await fetch(`${base}/api/tasks`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: "E2E smoke (default model)",
        instruction:
          "Read the file hello.txt in this workspace using your file-read tool, then reply with exactly the file's contents and nothing else.",
        workspace: DEMO_WS,
        timeoutMs: 600000,
        maxAttempts: 1,
        // Deliberately NO agent/model: must fall back to AJAX_DEFAULT_*.
      }),
    });
    const created = await createRes.json();
    if (createRes.status !== 201) throw new Error(`create task failed HTTP ${createRes.status}: ${JSON.stringify(created)}`);
    const taskId = created.task.id;

    let result = null;
    const deadline = Date.now() + 240000;
    while (Date.now() < deadline) {
      const res = await fetch(`${base}/api/tasks/${taskId}/result`, { headers });
      result = await res.json();
      if (!["queued", "running"].includes(result.status)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    const taskRes = await fetch(`${base}/api/tasks/${taskId}`, { headers });
    const { task } = await taskRes.json();
    const session = task.sessionID ? await runtime.client.getSession(task.sessionID) : null;

    const summary = {
      taskId,
      sessionId: task.sessionID ?? null,
      status: result?.status ?? null,
      attempts: task.attempts,
      durationMs: Date.now() - startedAt,
      ajaxPort: port,
      sessionAgent: session?.agent ?? null,
      sessionModel: session?.model ?? null,
      sessionLocation: session?.location?.directory ?? null,
      resultModelId: result?.result?.modelId ?? null,
      resultProviderID: result?.result?.providerID ?? null,
      expectedTextMatch: (result?.result?.text ?? "").trim() === EXPECTED.trim(),
      resultTextLength: result?.result?.text?.length ?? null,
      error: result?.error ?? null,
    };
    console.log(JSON.stringify(summary, null, 2));

    const modelOk =
      summary.sessionModel?.id === config.defaultModel.id &&
      summary.sessionModel?.providerID === config.defaultModel.providerID;
    exitCode = summary.status === "succeeded" && summary.expectedTextMatch && modelOk ? 0 : 1;
    console.log(
      exitCode === 0
        ? "E2E VERIFIED: no-model task succeeded via AJAX defaults and reproduced hello.txt exactly."
        : "E2E FAILED: see summary above."
    );
  } finally {
    await runtime.app.close().catch(() => {});
    fs.rmSync(config.dataDir, { recursive: true, force: true });
  }
  process.exitCode = exitCode;
}

main().catch((err) => {
  console.error(`E2E smoke failed: ${err?.message ?? err}`);
  process.exitCode = 1;
});
