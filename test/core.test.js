import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { validateCreateTask, validateInstruction, validatePagination } from "../src/validate.js";
import { TaskStore } from "../src/store.js";
import { FileService } from "../src/files.js";
import { makeTmpDir } from "../test-support/helpers.js";

test("validateCreateTask normalizes and rejects bad input", () => {
  const ok = validateCreateTask({ title: "  Hi ", instruction: "do it" });
  assert.deepEqual(ok, { title: "Hi", instruction: "do it" });
  assert.throws(() => validateCreateTask({ title: "x", instruction: "  " }), /must not be blank/);
  assert.throws(() => validateCreateTask({ title: "x", instruction: "y", shell: "rm -rf" }), /Unknown field "shell"/);
  assert.throws(() => validateCreateTask({ title: "x", instruction: "y", workspace: "relative/path" }), /absolute path/);
  assert.throws(() => validateCreateTask({ title: "x", instruction: "y", model: { id: "m" } }), /model\.providerID/);
  assert.throws(() => validateCreateTask({ instruction: "y" }), /"title"/);
  assert.throws(() => validateInstruction({ text: "" }), /at least 1/);
  assert.throws(() => validatePagination({ limit: "999" }), /between 1 and 200/);
});

test("store: create, idempotency, list/update, recover, remove", async (t) => {
  const tmp = await makeTmpDir(t);
  const file = path.join(tmp, "nested", "tasks.json");
  const store = new TaskStore(file);
  const { task, deduplicated } = store.create({ title: "A", instruction: "go", idempotencyKey: "k1" });
  assert.equal(deduplicated, false);
  assert.equal(task.status, "queued");
  const again = store.create({ title: "A", instruction: "go", idempotencyKey: "k1" });
  assert.equal(again.deduplicated, true);
  assert.equal(again.task.id, task.id);

  store.update(task.id, (x) => {
    x.status = "running";
    store.appendHistory(x, "task.running", "started");
  });
  store.flush();
  const reloaded = new TaskStore(file);
  assert.equal(reloaded.get(task.id).status, "running");

  const recovered = reloaded.recoverInterrupted();
  assert.equal(recovered.length, 1);
  assert.equal(reloaded.get(task.id).status, "queued");

  const { tasks, total } = reloaded.list({ status: "queued" });
  assert.equal(total, 1);
  assert.equal(tasks[0].id, task.id);
  reloaded.remove(task.id);
  assert.equal(reloaded.get(task.id), null);
  assert.throws(() => reloaded.require(task.id), /not found/);
});

test("store: corrupt file is backed up and store starts empty", async (t) => {
  const tmp = await makeTmpDir(t);
  const file = path.join(tmp, "tasks.json");
  fs.writeFileSync(file, "{not json", "utf8");
  const store = new TaskStore(file);
  assert.equal(store.list({}).total, 0);
  assert.ok(fs.readdirSync(tmp).some((f) => f.startsWith("tasks.json.corrupt-")));
});

test("FileService: containment, sensitive files, size cap, binary detection", async (t) => {
  const tmp = await makeTmpDir(t);
  fs.writeFileSync(path.join(tmp, "hello.txt"), "hello ajax", "utf8");
  fs.writeFileSync(path.join(tmp, ".env"), "SECRET=1", "utf8");
  fs.writeFileSync(path.join(tmp, "bin.dat"), Buffer.from([0, 1, 2, 3]));
  fs.writeFileSync(path.join(tmp, "big.txt"), "x".repeat(2048), "utf8");
  const svc = new FileService({ fileRoots: [tmp], rootDir: tmp, maxFileBytes: 1024 });

  const listed = svc.list(".");
  assert.ok(listed.entries.some((e) => e.name === "hello.txt"));
  const read = svc.read("hello.txt");
  assert.equal(read.content, "hello ajax");
  assert.equal(read.encoding, "utf8");
  assert.equal(svc.read("bin.dat").encoding, "base64");

  assert.throws(() => svc.read("../outside.txt"), (e) => e.code === "file_access_denied");
  assert.throws(() => svc.read(path.join(osTmp(), "outside.txt")), (e) => e.code === "file_access_denied");
  assert.throws(() => svc.read(".env"), (e) => e.code === "file_access_denied");
  assert.throws(() => svc.read("missing.txt"), (e) => e.code === "file_not_found");
  assert.throws(() => svc.read("big.txt"), (e) => e.status === 413);

  // Task workspace widens permitted roots for that task context only.
  const svc2 = new FileService({ fileRoots: [], rootDir: tmp, maxFileBytes: 1024 });
  assert.equal(svc2.read("hello.txt", { workspace: tmp }).content, "hello ajax");
});

test("FileService never serves AJAX runtime state under a permitted root", async (t) => {
  const tmp = await makeTmpDir(t);
  const dataDir = path.join(tmp, "data");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, "tasks.json"), '{"secret":"store"}', "utf8");
  fs.writeFileSync(path.join(tmp, "ok.txt"), "fine", "utf8");
  // No explicit file roots: falls back to the AJAX tree (tmp here), which contains data/.
  const svc = new FileService({ fileRoots: [], rootDir: tmp, maxFileBytes: 1024, dataDir });
  assert.equal(svc.read("ok.txt").content, "fine");
  assert.throws(() => svc.read("data/tasks.json"), (e) => e.code === "file_access_denied");
  assert.throws(() => svc.list("data"), (e) => e.code === "file_access_denied");
  const listed = svc.list(".");
  assert.ok(!listed.entries.some((e) => e.name === "data"), "protected dirs must be hidden from listings");
});

function osTmp() {
  return process.env.TMPDIR ?? process.env.TEMP ?? "C:\\Windows\\Temp";
}
