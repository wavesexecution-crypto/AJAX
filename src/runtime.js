import path from "node:path";
import { AuditLog } from "./audit.js";
import { EventBus } from "./events.js";
import { TaskExecutor } from "./executor.js";
import { FileService } from "./files.js";
import { createOpenCodeClient } from "./opencode-client.js";
import { createApp } from "./server.js";
import { ScreenshotService } from "./screenshot.js";
import { TaskStore } from "./store.js";

/** Wire all AJAX components together from a validated config.
 *  overrides: { screenshotService, screenshotCaptureFn } (tests inject a
 *  synthetic fixture capture so no real desktop is ever captured). */
export function buildRuntime(config, overrides = {}) {
  const events = new EventBus();
  const store = new TaskStore(path.join(config.dataDir, "tasks.json"));
  const audit = new AuditLog(path.join(config.dataDir, "audit.jsonl"));
  const client = createOpenCodeClient(config);
  const executor = new TaskExecutor({
    store,
    events,
    client,
    maxConcurrent: config.maxConcurrent,
    defaultTimeoutMs: config.taskTimeoutMs,
    defaultAgent: config.defaultAgent ?? null,
    defaultModel: config.defaultModel ?? null,
  });
  const fileService = new FileService({
    fileRoots: config.fileRoots,
    rootDir: config.rootDir,
    maxFileBytes: config.maxFileBytes,
    dataDir: config.dataDir,
  });
  const screenshotService = overrides.screenshotService ?? new ScreenshotService({
    ...(config.screenshot ?? {}),
    captureFn: overrides.screenshotCaptureFn ?? null,
  });
  const app = createApp({ config, store, events, audit, client, executor, fileService, screenshotService });
  return { config, events, store, audit, client, executor, fileService, screenshotService, app };
}
