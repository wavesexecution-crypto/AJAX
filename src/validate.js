import path from "node:path";
import { badRequest } from "./errors.js";

export const LIMITS = {
  title: 200,
  instruction: 20000,
  instructionFollowUp: 20000,
  workspace: 512,
  idempotencyKey: 128,
  metadataBytes: 8192,
  agentName: 128,
  modelPart: 200,
  jsonBodyBytes: 262144,
  filePath: 1024,
};

const MODEL_PART = /^[A-Za-z0-9._\-/:]+$/;

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function rejectUnknown(body, allowed, where) {
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) throw badRequest(`Unknown field "${key}" in ${where}`);
  }
}

function reqString(body, field, { min = 1, max, trim = true } = {}) {
  const v = body[field];
  if (typeof v !== "string") throw badRequest(`Field "${field}" is required and must be a string`);
  const s = trim ? v.trim() : v;
  if (s.length < min) throw badRequest(`Field "${field}" must be at least ${min} character(s)`);
  if (max && s.length > max) throw badRequest(`Field "${field}" must be at most ${max} characters`);
  return s;
}

function optString(body, field, { max } = {}) {
  const v = body[field];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") throw badRequest(`Field "${field}" must be a string`);
  const s = v.trim();
  if (s.length === 0) return undefined;
  if (max && s.length > max) throw badRequest(`Field "${field}" must be at most ${max} characters`);
  return s;
}

function optInt(body, field, { min, max } = {}) {
  const v = body[field];
  if (v === undefined || v === null) return undefined;
  if (!Number.isInteger(v)) throw badRequest(`Field "${field}" must be an integer`);
  if (min !== undefined && v < min) throw badRequest(`Field "${field}" must be >= ${min}`);
  if (max !== undefined && v > max) throw badRequest(`Field "${field}" must be <= ${max}`);
  return v;
}

export function validateModel(model) {
  if (!isPlainObject(model)) throw badRequest('Field "model" must be an object {id, providerID, variant?}');
  rejectUnknown(model, ["id", "providerID", "variant"], "model");
  for (const f of ["id", "providerID"]) {
    const v = model[f];
    if (typeof v !== "string" || !MODEL_PART.test(v) || v.length > LIMITS.modelPart) {
      throw badRequest(`Field "model.${f}" is required and must match [A-Za-z0-9._-/ :]+ (<=${LIMITS.modelPart} chars)`);
    }
  }
  const out = { id: model.id, providerID: model.providerID };
  if (model.variant !== undefined && model.variant !== null) {
    if (typeof model.variant !== "string" || !MODEL_PART.test(model.variant) || model.variant.length > LIMITS.modelPart) {
      throw badRequest(`Field "model.variant" is invalid`);
    }
    out.variant = model.variant;
  }
  return out;
}

function validateMetadata(metadata) {
  if (metadata === undefined || metadata === null) return undefined;
  if (!isPlainObject(metadata)) throw badRequest('Field "metadata" must be an object');
  const serialized = JSON.stringify(metadata);
  if (serialized.length > LIMITS.metadataBytes) {
    throw badRequest(`Field "metadata" must serialize to <= ${LIMITS.metadataBytes} bytes`);
  }
  return metadata;
}

export function validateCreateTask(body) {
  if (!isPlainObject(body)) throw badRequest("Request body must be a JSON object");
  rejectUnknown(body, ["title", "instruction", "workspace", "agent", "model", "timeoutMs", "maxAttempts", "metadata", "idempotencyKey"], "task");
  const out = {
    title: reqString(body, "title", { max: LIMITS.title }),
    instruction: reqString(body, "instruction", { max: LIMITS.instruction, trim: false }),
  };
  if (out.instruction.trim().length === 0) throw badRequest('Field "instruction" must not be blank');
  const workspace = optString(body, "workspace", { max: LIMITS.workspace });
  if (workspace !== undefined) {
    if (!path.isAbsolute(workspace)) throw badRequest('Field "workspace" must be an absolute path');
    out.workspace = path.normalize(workspace);
  }
  const agent = optString(body, "agent", { max: LIMITS.agentName });
  if (agent !== undefined) out.agent = agent;
  if (body.model !== undefined && body.model !== null) out.model = validateModel(body.model);
  const timeoutMs = optInt(body, "timeoutMs", { min: 1000, max: 7200000 });
  if (timeoutMs !== undefined) out.timeoutMs = timeoutMs;
  const maxAttempts = optInt(body, "maxAttempts", { min: 1, max: 10 });
  if (maxAttempts !== undefined) out.maxAttempts = maxAttempts;
  const metadata = validateMetadata(body.metadata);
  if (metadata !== undefined) out.metadata = metadata;
  const idempotencyKey = optString(body, "idempotencyKey", { max: LIMITS.idempotencyKey });
  if (idempotencyKey !== undefined) out.idempotencyKey = idempotencyKey;
  return out;
}

export function validateInstruction(body) {
  if (!isPlainObject(body)) throw badRequest("Request body must be a JSON object");
  rejectUnknown(body, ["text"], "instruction");
  const text = reqString(body, "text", { max: LIMITS.instructionFollowUp, trim: false });
  if (text.trim().length === 0) throw badRequest('Field "text" must not be blank');
  return { text };
}

export function validatePagination(query) {
  let limit = 50;
  let offset = 0;
  if (query.limit !== undefined) {
    if (!/^\d+$/.test(query.limit)) throw badRequest('Query "limit" must be a non-negative integer');
    limit = Number(query.limit);
    if (limit < 1 || limit > 200) throw badRequest('Query "limit" must be between 1 and 200');
  }
  if (query.offset !== undefined) {
    if (!/^\d+$/.test(query.offset)) throw badRequest('Query "offset" must be a non-negative integer');
    offset = Number(query.offset);
  }
  return { limit, offset };
}

export function validateStatusFilter(query) {
  const allowed = ["queued", "running", "succeeded", "failed", "cancelled"];
  if (query.status === undefined) return undefined;
  if (!allowed.includes(query.status)) throw badRequest(`Query "status" must be one of ${allowed.join(", ")}`);
  return query.status;
}

export function validateScreenshotArgs(body = {}) {
  if (!isPlainObject(body)) throw badRequest("Request body must be a JSON object");
  rejectUnknown(body, ["monitor", "format", "jpegQuality", "maxWidth", "maxHeight", "region"], "screenshot");
  const out = { monitor: 0, format: "jpeg", jpegQuality: 80 };
  const monitor = optInt(body, "monitor", { min: 0, max: 16 });
  if (monitor !== undefined) out.monitor = monitor;
  if (body.format !== undefined) {
    if (typeof body.format !== "string") throw badRequest('Field "format" must be a string');
    const f = body.format.trim().toLowerCase();
    if (!["png", "jpeg", "jpg"].includes(f)) throw badRequest('Field "format" must be "png" or "jpeg"');
    out.format = f === "jpg" ? "jpeg" : f;
  }
  const jpegQuality = optInt(body, "jpegQuality", { min: 1, max: 100 });
  if (jpegQuality !== undefined) out.jpegQuality = jpegQuality;
  const maxWidth = optInt(body, "maxWidth", { min: 1, max: 7680 });
  if (maxWidth !== undefined) out.maxWidth = maxWidth;
  const maxHeight = optInt(body, "maxHeight", { min: 1, max: 4320 });
  if (maxHeight !== undefined) out.maxHeight = maxHeight;
  if (body.region !== undefined && body.region !== null) {
    if (!isPlainObject(body.region)) throw badRequest('Field "region" must be an object {x, y, width, height}');
    rejectUnknown(body.region, ["x", "y", "width", "height"], "region");
    for (const f of ["x", "y", "width", "height"]) {
      if (!Number.isInteger(body.region[f])) throw badRequest(`Field "region.${f}" is required and must be an integer`);
    }
    const { x, y, width, height } = body.region;
    if (x < 0 || y < 0) throw badRequest('Field "region.x"/"region.y" must be >= 0');
    if (width < 1 || height < 1) throw badRequest('Field "region.width"/"region.height" must be positive');
    if (width > 8000 || height > 4000 || width * height > 8000 * 4000) {
      throw badRequest("Region is too large (max 8000x4000)");
    }
    out.region = { x, y, width, height };
  }
  return out;
}

export function requirePlainObject(body) {
  if (!isPlainObject(body)) throw badRequest("Request body must be a JSON object");
  return body;
}
