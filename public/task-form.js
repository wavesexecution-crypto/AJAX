"use strict";

/**
 * Turn the dashboard's single "New task" goal box (+ collapsed options)
 * into the existing POST /api/tasks payload. Pure and unit-testable; the
 * server-side validation in src/validate.js remains authoritative.
 *
 * The goal text becomes the instruction verbatim. The title is the
 * explicit title option when given, otherwise the goal's first non-empty
 * line (collapsed, capped at the server's 200-char title limit).
 * Untouched options are omitted entirely, preserving the server-configured
 * defaults (AJAX_DEFAULT_AGENT / AJAX_DEFAULT_MODEL_* applied by the
 * executor at session creation) exactly as the previous form behaved.
 */

export const TITLE_MAX = 200;

function capTitle(text) {
  const s = String(text ?? "").trim().replace(/\s+/g, " ");
  if (s.length <= TITLE_MAX) return s;
  return `${s.slice(0, TITLE_MAX - 3).trimEnd()}...`;
}

export function deriveTitle(goal) {
  const firstLine = String(goal ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  return capTitle(firstLine ?? "");
}

function optString(value) {
  const s = String(value ?? "").trim();
  return s ? s : undefined;
}

function optPositiveInt(value, field) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${field} must be a positive whole number.`);
  return n;
}

/**
 * Build the POST /api/tasks body. Throws Error with a user-ready message
 * for blank goals or a half-specified model (same rule the old form used).
 */
export function buildTaskPayload({ goal, title, workspace, agent, modelId, providerId, maxAttempts, timeoutMin } = {}) {
  const instruction = String(goal ?? "");
  if (!instruction.trim()) throw new Error("Describe the goal first — the task box is empty.");

  const body = {
    title: optString(title) ? capTitle(title) : deriveTitle(instruction),
    instruction,
  };

  const ws = optString(workspace);
  if (ws) body.workspace = ws;
  const ag = optString(agent);
  if (ag) body.agent = ag;

  const model = optString(modelId);
  const provider = optString(providerId);
  if (Boolean(model) !== Boolean(provider)) {
    throw new Error("Model needs both an ID and a provider ID (or leave both blank to use the configured default).");
  }
  if (model && provider) body.model = { id: model, providerID: provider };

  const attempts = optPositiveInt(maxAttempts, "Max attempts");
  if (attempts !== undefined) body.maxAttempts = attempts;
  const timeout = optPositiveInt(timeoutMin, "Timeout (minutes)");
  if (timeout !== undefined) body.timeoutMs = timeout * 60000;

  return body;
}
