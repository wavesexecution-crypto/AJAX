import test from "node:test";
import assert from "node:assert/strict";
import { authenticate, requireRole, hashToken } from "../src/auth.js";
import { loadConfig, isLoopbackHost } from "../src/config.js";

const tokens = [
  { role: "viewer", keyId: "viewer:aaaaaaaa", hash: hashToken("viewer-token-1234567") },
  { role: "operator", keyId: "operator:bbbbbbbb", hash: hashToken("operator-token-123456") },
  { role: "admin", keyId: "admin:cccccccc", hash: hashToken("admin-token-123456789") },
];

test("authenticate accepts bearer and x-api-key, rejects wrong/missing tokens", () => {
  assert.deepEqual(authenticate({ authorization: "Bearer viewer-token-1234567" }, tokens), {
    role: "viewer",
    keyId: "viewer:aaaaaaaa",
  });
  assert.equal(authenticate({ "x-api-key": "operator-token-123456" }, tokens)?.role, "operator");
  assert.equal(authenticate({ authorization: "Bearer wrong-token-000000" }, tokens), null);
  assert.equal(authenticate({}, tokens), null);
  assert.equal(authenticate({ authorization: "Basic abc" }, tokens), null);
});

test("requireRole enforces rank viewer < operator < admin", () => {
  const viewer = { role: "viewer", keyId: "v" };
  assert.throws(() => requireRole(viewer, "operator"), /requires the operator role/);
  assert.doesNotThrow(() => requireRole(viewer, "viewer"));
  assert.doesNotThrow(() => requireRole({ role: "admin", keyId: "a" }, "operator"));
});

test("config rejects missing tokens, short tokens, and non-loopback without opt-in", () => {
  assert.throws(
    () => loadConfig({ env: { AJAX_HOST: "127.0.0.1" } }),
    (err) => err.code === "config_error" && err.details.some((d) => d.includes("No API tokens"))
  );
  assert.throws(
    () => loadConfig({ env: { AJAX_HOST: "127.0.0.1", AJAX_ADMIN_TOKEN: "short" } }),
    (err) => err.details.some((d) => d.includes("at least 16 characters"))
  );
  assert.throws(
    () => loadConfig({ env: { AJAX_HOST: "0.0.0.0", AJAX_ADMIN_TOKEN: "admin-token-123456789" } }),
    (err) => err.details.some((d) => d.includes("AJAX_ALLOW_REMOTE=1"))
  );
  const remote = loadConfig({
    env: { AJAX_HOST: "0.0.0.0", AJAX_ALLOW_REMOTE: "1", AJAX_ADMIN_TOKEN: "admin-token-123456789" },
  });
  assert.equal(remote.allowRemote, true);
  assert.equal(isLoopbackHost("localhost"), true);
  assert.equal(isLoopbackHost("192.168.1.5"), false);
});

test("config rejects invalid numeric settings instead of storing NaN/negative values", () => {
  const base = { AJAX_HOST: "127.0.0.1", AJAX_ADMIN_TOKEN: "admin-token-123456789" };
  for (const [key, value] of [
    ["AJAX_MAX_CONCURRENT", "abc"],
    ["AJAX_MAX_CONCURRENT", "0"],
    ["AJAX_TASK_TIMEOUT_MS", "-5"],
    ["AJAX_MAX_FILE_BYTES", "xyz"],
  ]) {
    assert.throws(
      () => loadConfig({ env: { ...base, [key]: value } }),
      (err) => err.code === "config_error" && err.details.some((d) => d.includes(key)),
      `${key}=${value} must be rejected`
    );
  }
});

test("config parses optional AJAX default agent/model and rejects half-specified model", () => {
  const base = { AJAX_HOST: "127.0.0.1", AJAX_ADMIN_TOKEN: "admin-token-123456789" };
  const none = loadConfig({ env: { ...base } });
  assert.equal(none.defaultAgent, null);
  assert.equal(none.defaultModel, null);

  const cfg = loadConfig({
    env: {
      ...base,
      AJAX_DEFAULT_AGENT: "build",
      AJAX_DEFAULT_MODEL_ID: "muse-ember-1.1-free",
      AJAX_DEFAULT_PROVIDER_ID: "opencode",
      AJAX_DEFAULT_MODEL_VARIANT: "max",
    },
  });
  assert.equal(cfg.defaultAgent, "build");
  assert.deepEqual(cfg.defaultModel, { id: "muse-ember-1.1-free", providerID: "opencode", variant: "max" });

  const noVariant = loadConfig({
    env: { ...base, AJAX_DEFAULT_MODEL_ID: "muse-ember-1.1-free", AJAX_DEFAULT_PROVIDER_ID: "opencode" },
  });
  assert.deepEqual(noVariant.defaultModel, { id: "muse-ember-1.1-free", providerID: "opencode" });

  for (const extra of [
    { AJAX_DEFAULT_MODEL_ID: "muse-ember-1.1-free" },
    { AJAX_DEFAULT_PROVIDER_ID: "opencode" },
    { AJAX_DEFAULT_MODEL_VARIANT: "max" },
    { AJAX_DEFAULT_MODEL_ID: "bad model!", AJAX_DEFAULT_PROVIDER_ID: "opencode" },
    { AJAX_DEFAULT_MODEL_ID: "ok", AJAX_DEFAULT_PROVIDER_ID: "bad provider!" },
  ]) {
    assert.throws(
      () => loadConfig({ env: { ...base, ...extra } }),
      (err) => err.code === "config_error",
      JSON.stringify(extra)
    );
  }
});

test("config allows insecure dev only on loopback with explicit flag", () => {
  const cfg = loadConfig({ env: { AJAX_HOST: "127.0.0.1", AJAX_ALLOW_INSECURE_DEV: "1" } });
  assert.equal(cfg.insecureDev, true);
  assert.equal(cfg.tokens.length, 0);
  assert.throws(
    () => loadConfig({ env: { AJAX_HOST: "0.0.0.0", AJAX_ALLOW_REMOTE: "1", AJAX_ALLOW_INSECURE_DEV: "1" } }),
    (err) => err.details.some((d) => d.includes("only permitted on loopback"))
  );
});
