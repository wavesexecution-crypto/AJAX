import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AjaxError } from "./errors.js";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_HELPER_PATH = path.join(SRC_DIR, "screenshot-capture.py");
export const DEFAULT_MAX_SCREENSHOT_BYTES = 6 * 1024 * 1024;

const MIME_BY_FORMAT = { png: "image/png", jpeg: "image/jpeg" };

export function mimeForFormat(format) {
  return MIME_BY_FORMAT[format] ?? null;
}

function normalizeFormat(format) {
  const f = String(format ?? "").toLowerCase();
  if (f === "jpg") return "jpeg";
  return f;
}

/** Redact anything base64-looking and cap length: errors must never carry image bytes. */
export function sanitizeCaptureError(text) {
  return String(text ?? "")
    .replace(/[A-Za-z0-9+/=_-]{200,}/g, "[redacted]")
    .slice(0, 300)
    .trim();
}

function unavailable(message) {
  return new AjaxError(503, "screenshot_unavailable", sanitizeCaptureError(message));
}

function invalidResponse(message) {
  return new AjaxError(502, "screenshot_invalid_response", sanitizeCaptureError(message));
}

function hasValidMagic(buf, format) {
  if (format === "png") {
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    // Header AND trailer: a truncated capture (valid signature, missing
    // IEND) must not be reported as a good image. Real PNG encoders always
    // terminate with the 12-byte IEND chunk.
    const iend = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
    return (
      buf.length >= sig.length + iend.length &&
      sig.every((b, i) => buf[i] === b) &&
      iend.every((b, i) => buf[buf.length - iend.length + i] === b)
    );
  }
  if (format === "jpeg") {
    // SOI marker (FF D8 FF) and EOI trailer (FF D9): a truncated JPEG has
    // the header but not the terminator.
    return (
      buf.length >= 4 &&
      buf[0] === 0xff &&
      buf[1] === 0xd8 &&
      buf[2] === 0xff &&
      buf[buf.length - 2] === 0xff &&
      buf[buf.length - 1] === 0xd9
    );
  }
  return false;
}

/**
 * Desktop screenshot capture for AJAX.
 *
 * The actual capture is Awayeyes' own implementation
 * (``D:\Awayeyes\agent\screen.py``: mss grab, Pillow ImageGrab fallback,
 * PNG/JPEG encoding). This service runs that code with Awayeyes' venv
 * Python via ``screenshot-capture.py`` and returns the encoded image to the
 * caller in memory only -- nothing is written to disk, persisted, or
 * logged. ``captureFn`` is injectable for tests (synthetic fixtures; no
 * real desktop is captured in automated tests).
 */
export class ScreenshotService {
  constructor({
    enabled = true,
    pythonPath = null,
    awayeyesRoot = null,
    helperPath = DEFAULT_HELPER_PATH,
    timeoutMs = 30000,
    maxBytes = DEFAULT_MAX_SCREENSHOT_BYTES,
    captureFn = null,
  } = {}) {
    this.enabled = enabled;
    this.pythonPath = pythonPath;
    this.awayeyesRoot = awayeyesRoot;
    this.helperPath = helperPath;
    this.timeoutMs = timeoutMs;
    this.maxBytes = maxBytes;
    this.captureFn = captureFn;
  }

  async capture(params) {
    if (!this.enabled) {
      throw unavailable("Desktop screenshot is disabled (AJAX_SCREENSHOT_ENABLED=0)");
    }
    let raw;
    try {
      raw = this.captureFn ? await this.captureFn(params) : await this.#runPythonCapture(params);
    } catch (err) {
      if (err instanceof AjaxError) throw err;
      throw unavailable(`Desktop screenshot unavailable: ${sanitizeCaptureError(err?.message ?? err)}`);
    }
    return this.#normalize(raw, params);
  }

  #normalize(raw, params) {
    if (!raw || typeof raw !== "object") throw invalidResponse("Screenshot capture returned no result");

    let buf;
    if (Buffer.isBuffer(raw.data)) {
      buf = raw.data;
    } else if (Buffer.isBuffer(raw.imageBytes)) {
      buf = raw.imageBytes;
    } else if (typeof raw.imageBase64 === "string" || typeof raw.image_base64 === "string") {
      const b64 = raw.imageBase64 ?? raw.image_base64;
      buf = Buffer.from(b64, "base64");
      // Reject non-canonical/garbage base64 instead of silently decoding it.
      if (buf.toString("base64") !== b64.replace(/\s+/g, "")) {
        throw invalidResponse("Screenshot capture returned invalid image data");
      }
    } else if (typeof raw.data === "string") {
      buf = Buffer.from(raw.data, "base64");
    } else {
      throw invalidResponse("Screenshot capture returned no image data");
    }

    if (buf.length === 0) throw invalidResponse("Screenshot capture returned an empty image");
    if (buf.length > this.maxBytes) {
      throw new AjaxError(
        413,
        "screenshot_too_large",
        `Screenshot is ${buf.length} bytes; limit is ${this.maxBytes}. Retry with format "jpeg", a lower jpegQuality, or maxWidth/maxHeight caps.`
      );
    }
    const declaredSize = raw.sizeBytes ?? raw.size_bytes;
    if (declaredSize !== undefined && declaredSize !== buf.length) {
      throw invalidResponse("Screenshot size metadata does not match the captured image");
    }

    const format = normalizeFormat(raw.format ?? params.format);
    const mimeType = mimeForFormat(format);
    if (!mimeType) throw invalidResponse(`Screenshot capture returned an unsupported format: ${format}`);
    if (!hasValidMagic(buf, format)) {
      throw invalidResponse("Screenshot capture returned data that is not a valid image for its declared format");
    }

    const width = Number(raw.width);
    const height = Number(raw.height);
    if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
      throw invalidResponse("Screenshot capture returned invalid dimensions");
    }

    return {
      dataBase64: buf.toString("base64"),
      mimeType,
      format,
      width,
      height,
      sizeBytes: buf.length,
      monitor: Number.isInteger(raw.monitor) ? raw.monitor : (params.monitor ?? 0),
      capturedAt: new Date().toISOString(),
    };
  }

  async #runPythonCapture(params) {
    const pythonPath = this.pythonPath;
    if (!pythonPath || !fs.existsSync(pythonPath)) {
      throw unavailable("Awayeyes capture runtime is unavailable (Python interpreter not found)");
    }
    if (!this.awayeyesRoot || !fs.existsSync(path.join(this.awayeyesRoot, "agent", "screen.py"))) {
      throw unavailable("Awayeyes screen-capture module is unavailable (AWAYEYES_ROOT not found)");
    }
    if (!fs.existsSync(this.helperPath)) {
      throw unavailable("AJAX screenshot helper is unavailable");
    }

    const stdoutCap = Math.ceil(this.maxBytes * (4 / 3)) + 262144;
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };
      const child = spawn(pythonPath, [this.helperPath], {
        env: { ...process.env, AWAYEYES_ROOT: this.awayeyesRoot },
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });

      const timer = setTimeout(() => {
        try { child.kill("SIGKILL"); } catch {}
        fail(unavailable(`Desktop screenshot timed out after ${this.timeoutMs} ms`));
      }, this.timeoutMs);
      timer.unref?.();

      const stdoutChunks = [];
      let stdoutBytes = 0;
      const stderrChunks = [];
      let stderrBytes = 0;

      child.stdout.on("data", (chunk) => {
        stdoutBytes += chunk.length;
        if (stdoutBytes > stdoutCap) {
          try { child.kill("SIGKILL"); } catch {}
          fail(new AjaxError(413, "screenshot_too_large", "Screenshot capture exceeded the maximum allowed size"));
          return;
        }
        stdoutChunks.push(chunk);
      });
      child.stderr.on("data", (chunk) => {
        stderrBytes += chunk.length;
        if (stderrBytes <= 8192) stderrChunks.push(chunk);
      });
      child.on("error", (err) => fail(unavailable(`Desktop screenshot unavailable: ${sanitizeCaptureError(err.message)}`)));
      child.on("close", (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const stdout = Buffer.concat(stdoutChunks).toString("utf8").trim();
        const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
        if (code !== 0) {
          let detail = stderr;
          try {
            const parsed = JSON.parse(stderr);
            if (typeof parsed?.error === "string") detail = parsed.error;
          } catch {}
          fail(unavailable(`Desktop screenshot unavailable: ${sanitizeCaptureError(detail || `capture helper exited ${code}`)}`));
          return;
        }
        let parsed;
        try {
          // The helper prints exactly one JSON object; tolerate trailing lines.
          const lines = stdout.split(/\r?\n/).filter(Boolean);
          parsed = JSON.parse(lines[lines.length - 1]);
        } catch {
          fail(invalidResponse("Screenshot capture returned an unreadable response"));
          return;
        }
        resolve(parsed);
      });

      child.stdin.on("error", () => {});
      child.stdin.end(JSON.stringify({
        monitor: params.monitor ?? 0,
        format: params.format,
        jpegQuality: params.jpegQuality,
        maxWidth: params.maxWidth ?? null,
        maxHeight: params.maxHeight ?? null,
        region: params.region ?? null,
      }));
    });
  }
}
