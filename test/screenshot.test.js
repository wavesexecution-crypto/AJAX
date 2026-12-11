import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { validateScreenshotArgs } from "../src/validate.js";
import { ScreenshotService, sanitizeCaptureError } from "../src/screenshot.js";
import { makeServer, api, TOKENS } from "../test-support/helpers.js";

// Synthetic 1x1 transparent PNG -- automated tests never capture a real desktop.
const FIXTURE_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const fixtureCapture = (counter) => async (params) => {
  counter.calls += 1;
  counter.lastParams = params;
  return {
    width: 1,
    height: 1,
    monitor: params.monitor ?? 0,
    format: "png",
    image_base64: FIXTURE_PNG_B64,
    size_bytes: Buffer.from(FIXTURE_PNG_B64, "base64").length,
  };
};

async function mcpCall(baseUrl, token, method, params, id = 1) {
  return api(baseUrl, "/mcp", { token, method: "POST", body: { jsonrpc: "2.0", id, method, params } });
}

test("validateScreenshotArgs: defaults, normalization, rejection", () => {
  assert.deepEqual(validateScreenshotArgs({}), { monitor: 0, format: "jpeg", jpegQuality: 80 });
  assert.equal(validateScreenshotArgs({ format: "JPG" }).format, "jpeg");
  assert.equal(validateScreenshotArgs({ format: "png", monitor: 2, jpegQuality: 50, maxWidth: 800 }).maxWidth, 800);
  assert.deepEqual(
    validateScreenshotArgs({ region: { x: 10, y: 20, width: 300, height: 200 } }).region,
    { x: 10, y: 20, width: 300, height: 200 }
  );
  assert.throws(() => validateScreenshotArgs({ format: "gif" }), /format/);
  assert.throws(() => validateScreenshotArgs({ path: "C:\\secret.png" }), /Unknown field "path"/);
  assert.throws(() => validateScreenshotArgs({ monitor: -1 }), />= 0|between|minimum|at least/i);
  assert.throws(() => validateScreenshotArgs({ jpegQuality: 101 }), /jpegQuality/);
  assert.throws(() => validateScreenshotArgs({ region: { x: 0, y: 0, width: 9000, height: 10 } }), /too large/);
  assert.throws(() => validateScreenshotArgs({ region: { x: 0, y: 0, width: 10 } }), /region\.height/);
  assert.throws(() => validateScreenshotArgs({ region: { x: -1, y: 0, width: 10, height: 10 } }), />= 0/);
});

test("ScreenshotService: disabled and unavailable paths never invoke capture", async () => {
  let calls = 0;
  const disabled = new ScreenshotService({ enabled: false, captureFn: async () => { calls += 1; } });
  await assert.rejects(
    () => disabled.capture(validateScreenshotArgs({})),
    (e) => e.code === "screenshot_unavailable" && e.status === 503
  );
  assert.equal(calls, 0);

  // Awayeyes unavailable: bogus python/root must fail closed without capturing.
  const missing = new ScreenshotService({
    pythonPath: path.join("no", "such", "python.exe"),
    awayeyesRoot: path.join("no", "such", "awayeyes"),
  });
  await assert.rejects(
    () => missing.capture(validateScreenshotArgs({})),
    (e) => e.code === "screenshot_unavailable"
  );

  const failing = new ScreenshotService({
    captureFn: async () => { throw new Error(`boom ${"A".repeat(400)}`); },
  });
  await assert.rejects(
    () => failing.capture(validateScreenshotArgs({})),
    (e) => e.code === "screenshot_unavailable" && !e.message.includes("A".repeat(200)) && e.message.includes("[redacted]")
  );
});

test("ScreenshotService: validates image bytes, magic, size cap", async () => {
  const ok = new ScreenshotService({ captureFn: fixtureCapture({ calls: 0 }) });
  const shot = await ok.capture(validateScreenshotArgs({}));
  assert.equal(shot.mimeType, "image/png");
  assert.equal(shot.width, 1);
  assert.match(shot.dataBase64, /^iVBOR/);

  const badMagic = new ScreenshotService({
    captureFn: async () => ({ width: 1, height: 1, format: "png", image_base64: Buffer.from("not an image").toString("base64") }),
  });
  await assert.rejects(() => badMagic.capture(validateScreenshotArgs({})), (e) => e.code === "screenshot_invalid_response");

  const tooLarge = new ScreenshotService({ maxBytes: 8, captureFn: fixtureCapture({ calls: 0 }) });
  await assert.rejects(() => tooLarge.capture(validateScreenshotArgs({})), (e) => e.code === "screenshot_too_large" && e.status === 413);

  assert.ok(!sanitizeCaptureError("x".repeat(500)).includes("x".repeat(200)));
});

test("MCP ajax_screenshot_desktop: discoverable, operator-only, returns image content without persisting bytes in text/audit", async (t) => {
  const counter = { calls: 0, lastParams: null };
  const { baseUrl } = await makeServer(t, { screenshotCaptureFn: fixtureCapture(counter) });

  const list = await mcpCall(baseUrl, TOKENS.operator, "tools/list", {}, 2);
  const tool = list.json.result.tools.find((x) => x.name === "ajax_screenshot_desktop");
  assert.ok(tool, "ajax_screenshot_desktop must be discoverable via tools/list");
  assert.equal(tool.title, "Screenshot desktop");
  assert.equal(tool.annotations.readOnlyHint, true);
  assert.equal(tool.inputSchema.properties.format.enum.join(","), "jpeg,jpg,png");
  assert.ok(tool.inputSchema.properties.region);

  // Viewer role is rejected BEFORE any capture happens.
  const viewerDenied = await mcpCall(baseUrl, TOKENS.viewer, "tools/call", { name: "ajax_screenshot_desktop", arguments: {} }, 3);
  assert.equal(viewerDenied.json.result.isError, true);
  assert.match(viewerDenied.json.result.content[0].text, /operator role/);
  assert.equal(counter.calls, 0, "viewer must not trigger a capture");

  // Unauthenticated MCP is rejected at the transport (401), also pre-capture.
  const anon = await api(baseUrl, "/mcp", { method: "POST", body: { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "ajax_screenshot_desktop", arguments: {} } } });
  assert.equal(anon.status, 401);
  assert.equal(counter.calls, 0);

  // Invalid args are rejected before capture.
  const badArgs = await mcpCall(baseUrl, TOKENS.operator, "tools/call", { name: "ajax_screenshot_desktop", arguments: { format: "gif" } }, 5);
  assert.equal(badArgs.json.result.isError, true);
  assert.equal(counter.calls, 0);

  // Operator success: real MCP image content block + metadata-only text/structured.
  const ok = await mcpCall(baseUrl, TOKENS.operator, "tools/call", { name: "ajax_screenshot_desktop", arguments: {} }, 6);
  assert.equal(ok.json.result.isError, false, JSON.stringify(ok.json).slice(0, 500));
  assert.equal(counter.calls, 1);
  assert.equal(counter.lastParams.format, "jpeg");
  const imageBlock = ok.json.result.content.find((c) => c.type === "image");
  assert.ok(imageBlock, "result must contain an MCP image content block");
  assert.equal(imageBlock.mimeType, "image/png");
  assert.equal(imageBlock.data, FIXTURE_PNG_B64);
  const textBlock = ok.json.result.content.find((c) => c.type === "text");
  const meta = JSON.parse(textBlock.text);
  assert.equal(meta.screenshot.width, 1);
  assert.equal(meta.screenshot.height, 1);
  assert.equal(meta.screenshot.format, "png");
  assert.ok(meta.screenshot.capturedAt);
  assert.ok(!textBlock.text.includes(FIXTURE_PNG_B64), "image bytes must not be duplicated into the text block");
  assert.ok(!JSON.stringify(ok.json.result.structuredContent).includes(FIXTURE_PNG_B64), "image bytes must not be in structuredContent");

  // Audit (admin) records metadata only -- never image bytes or tokens.
  const audit = await api(baseUrl, "/api/audit", { token: TOKENS.admin });
  assert.equal(audit.status, 200);
  const auditJson = JSON.stringify(audit.json);
  assert.ok(audit.json.entries.some((e) => e.action === "screenshot.desktop" && e.outcome === "ok"));
  assert.ok(!auditJson.includes(FIXTURE_PNG_B64), "audit must never contain screenshot bytes");
  assert.ok(!auditJson.includes(TOKENS.operator), "audit must never contain tokens");
});

test("MCP ajax_screenshot_desktop: capture failure surfaces as tool error, no image block", async (t) => {
  const { baseUrl } = await makeServer(t, {
    screenshotCaptureFn: async () => { throw new Error("capture unavailable in this session: BitBlt"); },
  });
  const res = await mcpCall(baseUrl, TOKENS.operator, "tools/call", { name: "ajax_screenshot_desktop", arguments: {} }, 7);
  assert.equal(res.json.result.isError, true);
  assert.match(res.json.result.content[0].text, /screenshot_unavailable/);
  assert.ok(!res.json.result.content.some((c) => c.type === "image"));
});

test("MCP ajax_screenshot_desktop: disabled via AJAX_SCREENSHOT_ENABLED=0", async (t) => {
  const counter = { calls: 0, lastParams: null };
  const { baseUrl } = await makeServer(t, {
    env: { AJAX_SCREENSHOT_ENABLED: "0" },
    screenshotCaptureFn: fixtureCapture(counter),
  });
  const res = await mcpCall(baseUrl, TOKENS.operator, "tools/call", { name: "ajax_screenshot_desktop", arguments: {} }, 8);
  assert.equal(res.json.result.isError, true);
  assert.match(res.json.result.content[0].text, /disabled/);
  assert.equal(counter.calls, 0);
});
