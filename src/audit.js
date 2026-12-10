import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

/** Append-only JSONL audit log. Never log tokens, prompts or file contents. */
export class AuditLog {
  constructor(filePath) {
    this.filePath = filePath;
    if (filePath) fs.mkdirSync(path.dirname(filePath), { recursive: true });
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
        fs.appendFileSync(this.filePath, JSON.stringify(entry) + "\n", "utf8");
      } catch {
        // auditing must never crash request handling; console is the fallback signal
        console.error("audit write failed", entry);
      }
    }
    return entry;
  }

  read({ limit = 200 } = {}) {
    if (!this.filePath || !fs.existsSync(this.filePath)) return [];
    const lines = fs.readFileSync(this.filePath, "utf8").split(/\r?\n/).filter(Boolean);
    return lines.slice(-limit).map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    }).filter(Boolean).reverse();
  }
}

export function contentHash(text) {
  return createHash("sha256").update(String(text), "utf8").digest("hex").slice(0, 16);
}

function sanitizeDetail(detail) {
  if (typeof detail === "string") return detail.slice(0, 500);
  if (detail && typeof detail === "object") {
    const out = {};
    for (const [k, v] of Object.entries(detail)) {
      if (/token|secret|password|authorization|text$|instruction|content/i.test(k)) {
        out[k] = typeof v === "string" ? { redacted: true, length: v.length, sha256_16: contentHash(v) } : "[redacted]";
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return detail;
}
