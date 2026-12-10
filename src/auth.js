import { createHash, timingSafeEqual } from "node:crypto";
import { forbidden, unauthorized } from "./errors.js";

export const ROLE_RANK = { viewer: 1, operator: 2, admin: 3 };

export function hashToken(token) {
  return createHash("sha256").update(String(token), "utf8").digest("hex");
}

export function keyIdFor(role, tokenHash) {
  return `${role}:${tokenHash.slice(0, 8)}`;
}

/** tokens: [{role, keyId, hash}] — hash is sha256 hex of the bearer token. */
export function authenticate(headers, tokens) {
  const raw =
    headers["x-api-key"] ??
    (typeof headers.authorization === "string" && /^Bearer\s+/i.test(headers.authorization)
      ? headers.authorization.replace(/^Bearer\s+/i, "")
      : null);
  if (!raw) return null;
  const presented = Buffer.from(hashToken(raw), "utf8");
  let matched = null;
  for (const entry of tokens) {
    const candidate = Buffer.from(entry.hash, "utf8");
    if (candidate.length === presented.length && timingSafeEqual(candidate, presented)) {
      matched = entry;
    }
  }
  return matched ? { role: matched.role, keyId: matched.keyId } : null;
}

export function requireAuth(headers, tokens) {
  const actor = authenticate(headers, tokens);
  if (!actor) throw unauthorized();
  return actor;
}

export function requireRole(actor, minRole) {
  if (!actor || (ROLE_RANK[actor.role] ?? 0) < ROLE_RANK[minRole]) {
    throw forbidden(`This action requires the ${minRole} role`);
  }
  return actor;
}

export function generateToken() {
  // local import kept synchronous-safe for CLI init
  return `ajax_${cryptoRandomHex(24)}`;
}

function cryptoRandomHex(bytes) {
  // eslint-disable-next-line no-restricted-globals
  const arr = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}
