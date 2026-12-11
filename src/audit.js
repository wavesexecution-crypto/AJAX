import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const DEFAULT_AUDIT_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Append-only JSONL audit log with single-generation rotation. Never log
 * tokens, prompts or file contents. The file is bounded: when the next entry
 * would exceed maxBytes, the current file rotates to `<file>.1` (replacing
 * the previous generation) and a fresh file starts, so growth — and the
 * full-file read in read() — stays bounded forever.
 */
export class AuditLog {
  constructor(filePath, { maxBytes = DEFAULT_AUDIT_MAX_BYTES } = {}) {
    this.filePath = filePath;
    this.maxBytes = maxBytes;
    this._size = 0;
    if (filePath) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      try {
        this._size = fs.statSync(filePath).size;
      } catch {
        this._size = 0;
      }
    }
  }

  _rotate() {
    fs.renameSync(this.filePath, `${this.filePath}.1`);
    this._size = 0;
  }

  record({ actor = null, action, target = null, outcome = "ok", detail = undefined, ip = null }) {
    const entry = {
      ts: new Date().toISOString(),
      actor: actor ? { role: actor.role, keyId: actor.keyId } : null,
      action,
      target,
      outcome,
      ip,
    };
    if (detail !== undefined) entry.detail = sanitizeDetail(detail);
    if (this.filePath) {
      try {
        const line = JSON.stringify(entry) + "\n";
        const lineBytes = Buffer.byteLength(line, "utf8");
        if (this._size > 0 && this._size + lineBytes > this.maxBytes) {
          try {
            this._rotate();
          } catch {
            // Rotation failed (e.g. file locked): append anyway rather than
            // losing the audit entry.
          }
        }
        fs.appendFileSync(this.filePath, line, "utf8");
        this._size += lineBytes;
      } catch {
        // auditing must never crash request handling; console is the fallback signal
        console.error("audit write failed", entry);
      }
    }
    return entry;
  }

  read({ limit = 200 } = {}) {
    if (!this.filePath) return [];
    const files = [`${this.filePath}.1`, this.filePath].filter((f) => fs.existsSync(f));
    if (files.length === 0) return [];
    const lines = files.flatMap((f) => fs.readFileSync(f, "utf8").split(/\r?\n/)).filter(Boolean);
    return lines
      .slice(-limit)
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .reverse();
  }
}

export function contentHash(text) {
  return createHash("sha256").update(String(text), "utf8").digest("hex").slice(0, 16);
}

const SENSITIVE_KEY = /token|secret|password|authorization|credential|api[-_]?key/i;
const REDACT_VALUE_KEY = /text$|instruction|content/i;

function isSensitiveKey(k) {
  return SENSITIVE_KEY.test(k) || REDACT_VALUE_KEY.test(k);
}

/**
 * Recursive sanitizer: sensitive keys are replaced with a hash/length
 * fingerprint at ANY depth, strings are capped, arrays are capped, and
 * nesting depth is bounded so a detail object can never push an unbounded
 * or secret-bearing payload into the log.
 */
function sanitizeValue(v, depth) {
  if (typeof v === "string") return v.slice(0, 500);
  if (Array.isArray(v)) {
    if (depth > 3) return "[truncated]";
    return v.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }
  if (v && typeof v === "object") {
    if (depth > 3) return "[truncated]";
    const out = {};
    for (const [k, val] of Object.entries(v)) {
      if (isSensitiveKey(k)) {
        out[k] = typeof val === "string" ? { redacted: true, length: val.length, sha256_16: contentHash(val) } : "[redacted]";
      } else {
        out[k] = sanitizeValue(val, depth + 1);
      }
    }
    return out;
  }
  return v;
}

function sanitizeDetail(detail) {
  return sanitizeValue(detail, 0);
}
