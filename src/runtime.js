import path from "node:path";
import { AuditLog } from "./audit.js";
import { EventBus } from "./events.js";
import { TaskExecutor } from "./executor.js";
import { FileService } from "./files.js";
import { createOpenCodeClient } from "./opencode-client.js";
import { createApp } from "./server.js";
import { TaskStore } from "./store.js";

/** Wire all AJAX components together from a validated config. */
export function buildRuntime(config) {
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
  });
  const fileService = new FileService({
    fileRoots: config.fileRoots,
    rootDir: config.rootDir,
    maxFileBytes: config.maxFileBytes,
    dataDir: config.dataDir,
  });
  const app = createApp({ config, store, events, audit, client, executor, fileService });
  return { config, events, store, audit, client, executor, fileService, app };
}
