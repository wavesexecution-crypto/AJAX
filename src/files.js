import fs from "node:fs";
import path from "node:path";
import { AjaxError, badRequest } from "./errors.js";

const SENSITIVE = /(^\.env($|\.)|credential|secret|.*\.(pem|key|p12|pfx|kdbx)$|^id_rsa|^id_dsa|^id_ecdsa|^id_ed25519)/i;

function isContained(child, root) {
  const norm = (p) => (process.platform === "win32" ? p.toLowerCase() : p);
  const c = norm(path.resolve(child));
  const r = norm(path.resolve(root));
  return c === r || c.startsWith(r + path.sep);
}

export class FileService {
  constructor(config) {
    this.config = config; // {fileRoots, rootDir, maxFileBytes, dataDir?}
  }

  /**
   * AJAX runtime state that must never be served through file endpoints,
   * even when a permitted root contains it (e.g. the default AJAX-tree root):
   * the configured data dir, plus the conventional <root>/data and <root>/.git.
   */
  protectedRoots() {
    const candidates = [this.config.dataDir, this.config.rootDir && path.join(this.config.rootDir, "data"), this.config.rootDir && path.join(this.config.rootDir, ".git")];
    return [...new Set(candidates.filter(Boolean).map((r) => path.resolve(r)))];
  }

  _isProtected(p) {
    return this.protectedRoots().some((r) => isContained(p, r));
  }

  /** roots(taskContext): configured roots + task workspace; falls back to AJAX's own tree. */
  roots(task = undefined) {
    const roots = [...this.config.fileRoots];
    if (task?.workspace) roots.push(task.workspace);
    if (roots.length === 0) roots.push(this.config.rootDir);
    return [...new Set(roots.map((r) => path.resolve(r)))];
  }

  resolveContained(input, task = undefined) {
    if (typeof input !== "string" || input.trim().length === 0) throw badRequest('Query "path" is required');
    if (input.length > 1024) throw badRequest('Query "path" is too long');
    if (input.includes("\0")) throw badRequest('Query "path" contains invalid characters');
    const roots = this.roots(task);
    const abs = path.isAbsolute(input) ? path.normalize(input) : path.resolve(roots[0], input);
    const denied = () =>
      new AjaxError(403, "file_access_denied", `Path is outside the permitted roots or is a sensitive file: ${input}`);
    this._assertNotSensitive(abs, denied);
    if (this._isProtected(abs)) throw denied();
    if (!roots.some((r) => isContained(abs, r))) throw denied();
    let real;
    try {
      real = fs.realpathSync(abs);
    } catch {
      throw new AjaxError(404, "file_not_found", `Path does not exist: ${input}`);
    }
    this._assertNotSensitive(real, denied);
    if (this._isProtected(real)) throw denied();
    // Symlink escape check: the real location must also be inside a real root.
    const realRoots = roots.map((r) => {
      try {
        return fs.realpathSync(r);
      } catch {
        return r;
      }
    });
    if (!realRoots.some((r) => isContained(real, r))) throw denied();
    return real;
  }

  _assertNotSensitive(p, denied) {
    if (SENSITIVE.test(path.basename(p))) throw denied();
  }

  list(input = ".", task = undefined) {
    const dir = this.resolveContained(input, task);
    const stat = fs.statSync(dir);
    if (!stat.isDirectory()) throw badRequest('Query "path" must be a directory for listing');
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => !this._isProtected(path.join(dir, e.name)))
      .slice(0, 500)
      .map((e) => {
      const full = path.join(dir, e.name);
      let size = null;
      let modifiedAt = null;
      try {
        const s = fs.statSync(full);
        size = e.isDirectory() ? null : s.size;
        modifiedAt = new Date(s.mtimeMs).toISOString();
      } catch {}
      return { name: e.name, type: e.isDirectory() ? "directory" : "file", size, modifiedAt };
    });
    entries.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    return { path: dir, entries };
  }

  read(input, task = undefined) {
    const file = this.resolveContained(input, task);
    const stat = fs.statSync(file);
    if (!stat.isFile()) throw badRequest('Query "path" must be a file for reading');
    if (stat.size > this.config.maxFileBytes) {
      throw new AjaxError(413, "file_too_large", `File is ${stat.size} bytes; limit is ${this.config.maxFileBytes}`, {
        size: stat.size,
        limit: this.config.maxFileBytes,
      });
    }
    const buf = fs.readFileSync(file);
    const head = buf.subarray(0, 8192);
    const binary = head.includes(0);
    return {
      path: file,
      size: stat.size,
      modifiedAt: new Date(stat.mtimeMs).toISOString(),
      encoding: binary ? "base64" : "utf8",
      content: binary ? buf.toString("base64") : buf.toString("utf8"),
    };
  }
}
