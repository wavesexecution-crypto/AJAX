/**
 * A single body of liquid metal, drawn by marching rays through a distance
 * field. `stage` runs 0–3 and is the only thing the page controls:
 *   0 loose drops   1 a joined frame   2 one solid body   3 a body with running rings
 */

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform vec2 uCenter;
uniform float uUnit;
uniform float uTime;
uniform mat3 uTurn;
uniform vec4 uDrops[8];
uniform int uLoose;
uniform float uCorner;
uniform float uReach;
uniform vec4 uTouch;
uniform float uBlend;
uniform float uHalf;
uniform float uBridge;
uniform float uThick;
uniform float uBody;
uniform float uRipple;
uniform float uRing;
out vec4 color;

float join(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

/** A tube whose thickness bulges in beads that travel around it. */
float ring(vec3 p, vec2 tilt, float radius, float beads, float turn) {
  p.xy = mat2(tilt.x, -tilt.y, tilt.y, tilt.x) * p.xy;
  float away = length(vec2(length(p.xz) - radius, p.y));
  // Too far for the beads to matter.
  if (away > 0.4) return away - 0.111;
  float slot = 6.28318 / beads;
  float a = (mod(atan(p.z, p.x) - turn, slot) - slot * 0.5) * radius;
  float tube = (0.026 + 0.085 * exp(-a * a * 26.0)) * smoothstep(0.0, 0.5, uRing);
  return away - tube;
}

float field(vec3 p) {
  float d = 100.0;
  for (int i = 0; i < uLoose; i++) d = join(d, length(p - uDrops[i].xyz) - uDrops[i].w, uBlend);
  if (uBridge > 0.0) {
    // Softened, so the mirrored halves meet without a crease.
    vec3 q = sqrt(p * p + 0.006);
    vec3 e = q - uHalf;
    // How far past either end of the growing bridge each axis is.
    vec3 o = max(max(uHalf * (1.0 - uBridge) - q, e), 0.0);
    float edge = join(length(vec3(e.yz, o.x)), join(length(vec3(e.xz, o.y)), length(vec3(e.xy, o.z)), 0.12), 0.12);
    d = join(d, edge - uThick, 0.16);
    // Once the drops have landed, one mirrored corner stands in for all eight.
    if (uLoose == 0) d = join(d, length(e) - uCorner, uBlend);
  }
  if (uBody > 0.02) {
    float solid = length(p) - uBody;
    if (solid < 0.6) solid += uRipple * sin(p.x * 3.1 + uTime * 0.9) * sin(p.y * 2.7 - uTime * 0.7) * sin(p.z * 3.3 + uTime * 0.6);
    d = join(d, solid, uBlend);
  }
  if (uRing > 0.0) {
    d = join(d, ring(p, vec2(0.921, 0.389), mix(0.5, 1.42, uRing), 7.0, uTime * 0.55), 0.12);
    d = join(d, ring(p, vec2(0.843, -0.538), mix(0.5, 2.02, uRing), 9.0, -uTime * 0.38), 0.12);
  }
  if (uTouch.w > 0.0) d = join(d, length(p - uTouch.xyz) - uTouch.w, 0.45);
  return d;
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(1.0, -1.0) * 0.0025;
  return normalize(e.xyy * field(p + e.xyy) + e.yyx * field(p + e.yyx) + e.yxy * field(p + e.yxy) + e.xxx * field(p + e.xxx));
}

/** The dark studio the metal reflects: one large light above, a thin horizon, a strip to the side. */
float studio(vec3 d, float shift) {
  float y = d.y + shift + 0.16 * sin(d.x * 2.6 + uTime * 0.23) + 0.10 * sin(d.z * 3.7 - uTime * 0.19);
  float light = 0.012 + 0.10 * smoothstep(-0.2, -1.0, y);
  light += 1.25 * smoothstep(0.30, 0.38, y) * smoothstep(1.05, 0.45, y);
  light += 0.75 * smoothstep(-0.04, 0.0, y) * smoothstep(0.075, 0.035, y);
  light += 0.55 * smoothstep(0.62, 0.68, d.x + shift) * smoothstep(0.98, 0.78, d.x) * smoothstep(-0.9, 0.0, y);
  light += 0.30 * smoothstep(0.70, 0.95, -d.x + shift);
  return light;
}

void main() {
  vec2 at = (gl_FragCoord.xy - uCenter) / uUnit;
  vec3 eye = vec3(0.0, 0.0, 6.5);
  vec3 ray = normalize(vec3(at, -6.5));

  float b = dot(eye, ray);
  float inside = b * b - dot(eye, eye) + uReach * uReach;
  if (inside <= 0.0) { color = vec4(0.0); return; }
  float span = sqrt(inside);
  float t = -b - span;
  float end = -b + span;

  // Marched in the metal's own space, so only the ray turns.
  vec3 o = uTurn * eye;
  vec3 r = uTurn * ray;
  float pixel = 1.0 / uUnit;
  float nearest = 1.0;
  float nearestAt = t;
  bool hit = false;
  for (int i = 0; i < 72; i++) {
    float d = field(o + r * t);
    if (d < nearest) { nearest = d; nearestAt = t; }
    if (d < pixel * 0.4) { hit = true; break; }
    t += d * 0.86;
    if (t > end) break;
  }
  float cover = hit ? 1.0 : smoothstep(pixel * 1.6, 0.0, nearest);
  if (cover <= 0.0) { color = vec4(0.0); return; }

  vec3 p = o + r * (hit ? t : nearestAt);
  vec3 n = normalAt(p);
  vec3 bounce = reflect(r, n) * uTurn;
  float rim = pow(1.0 - max(dot(n, -r), 0.0), 3.0);
  // Red and blue bend a little differently, most of all near the rim.
  float split = 0.012 + 0.035 * rim;
  vec3 metal = vec3(studio(bounce, split), studio(bounce, 0.0), studio(bounce, -split));
  float shade = 0.45 + 0.55 * clamp(field(p + n * 0.22) / 0.22, 0.0, 1.0);
  metal = metal * shade + rim * 0.22;
  metal = 1.0 - exp(-metal * 1.7);
  color = vec4(metal * cover, cover);
}`

type Vec3 = [number, number, number]

/** Where each drop drifts while nothing is joined, and its size. */
const LOOSE: { at: Vec3; size: number }[] = [
  { at: [-1.3, 1.25, 0.3], size: 0.24 }, { at: [1.55, 1.35, -0.4], size: 0.17 },
  { at: [-1.0, -1.45, 0.5], size: 0.15 }, { at: [1.85, -0.55, 0.2], size: 0.29 },
  { at: [-0.25, 1.75, -0.6], size: 0.13 }, { at: [0.35, 0.15, 0.9], size: 0.36 },
  { at: [-0.75, -0.1, -1.0], size: 0.2 }, { at: [0.55, -1.75, -0.3], size: 0.22 },
]
/** The corner of the frame each drop belongs to. */
const CORNERS: Vec3[] = [[-1, 1, 1], [1, 1, -1], [-1, -1, 1], [1, -1, 1], [-1, 1, -1], [1, 1, 1], [-1, -1, -1], [1, -1, -1]]

const FRAME = 1.02
const UNIFORMS = ["uSize", "uCenter", "uUnit", "uTime", "uTurn", "uDrops", "uLoose", "uCorner", "uReach", "uTouch", "uBlend", "uHalf", "uBridge", "uThick", "uBody", "uRipple", "uRing"] as const

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount
/** 0 before `from`, 1 after `to`, eased between. */
const ramp = (value: number, from: number, to: number) => {
  const x = clamp((value - from) / (to - from))
  return x * x * (3 - 2 * x)
}

export interface Scene {
  stage: number
  /** Seconds of drift; it can run slower than the clock. */
  time: number
  /** Middle of the metal, in CSS pixels from the top left. */
  center: { x: number; y: number }
  /** CSS pixels per unit; the metal is about 4.6 units wide. */
  unit: number
  /** -1 to 1 across the stage, for a slight lean towards the pointer. */
  lean: { x: number; y: number }
  /** Pointer in units from the center, and how present it is (0–1). */
  touch: { x: number; y: number; force: number }
}

export interface LivingMetal {
  draw: (scene: Scene) => void
  resize: (width: number, height: number, density: number) => void
  dispose: () => void
}

/** Returns null where the browser can't draw it. */
export function createLivingMetal(canvas: HTMLCanvasElement): LivingMetal | null {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, powerPreference: "high-performance" })
  if (!gl) return null

  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost()) console.error("Living metal failed:", gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, "position")
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

  const at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>
  const drops = new Float32Array(32)
  let scale = 1

  return {
    resize(width, height, density) {
      scale = density
      canvas.width = Math.max(1, Math.round(width * density))
      canvas.height = Math.max(1, Math.round(height * density))
      gl.viewport(0, 0, canvas.width, canvas.height)
    },
    draw({ stage, time, center, unit, lean, touch }) {
      const placed = ramp(stage, 0, 0.72)
      const bridge = ramp(stage, 0.5, 1)
      const melt = ramp(stage, 1, 1.75)
      const settle = ramp(stage, 1.35, 2)
      const run = ramp(stage, 2, 3)

      const half = mix(FRAME, 0.3, melt)
      LOOSE.forEach(({ at: loose, size }, index) => {
        const drift = 1 - placed
        CORNERS[index].forEach((side, axis) => {
          const sway = Math.sin(time * (0.32 + index * 0.045) + index * 2.1 + axis * 1.7) * 0.2 * drift
          drops[index * 4 + axis] = mix(loose[axis] + sway, side * half, placed)
        })
        drops[index * 4 + 3] = mix(size, 0.185, placed)
      })

      const joined = bridge > 0 && settle < 1
      const turn = time * 0.16 + stage * 0.75 + 0.55 + lean.x * 0.28
      const tip = mix(0.42, 0.66, run) + lean.y * 0.2
      const [cy, sy, cx, sx] = [Math.cos(turn), Math.sin(turn), Math.cos(tip), Math.sin(tip)]
      // Screen to metal: undo the tip, then the turn. Stored column by column.
      const matrix = [cy, 0, sy, sy * sx, cx, -cy * sx, -sy * cx, sx, cy * cx]

      gl.uniform2f(at.uSize, canvas.width, canvas.height)
      gl.uniform2f(at.uCenter, center.x * scale, canvas.height - center.y * scale)
      gl.uniform1f(at.uUnit, unit * scale)
      gl.uniform1f(at.uTime, time)
      gl.uniformMatrix3fv(at.uTurn, false, matrix)
      gl.uniform4fv(at.uDrops, drops)
      gl.uniform1i(at.uLoose, placed < 1 ? 8 : 0)
      gl.uniform1f(at.uCorner, mix(0.185, -0.3, settle))
      // How far out the metal can be; everything past it is skipped.
      gl.uniform1f(at.uReach, Math.max(mix(2.6, 2.05, placed), run > 0 ? mix(1.4, 2.2, run) : 0, touch.force > 0.02 ? 2.75 : 0))
      const reach: Vec3 = [touch.x, touch.y, 1.1]
      gl.uniform4f(
        at.uTouch,
        matrix[0] * reach[0] + matrix[3] * reach[1] + matrix[6] * reach[2],
        matrix[1] * reach[0] + matrix[4] * reach[1] + matrix[7] * reach[2],
        matrix[2] * reach[0] + matrix[5] * reach[1] + matrix[8] * reach[2],
        0.15 * touch.force,
      )
      gl.uniform1f(at.uBlend, mix(0.3, 0.75, melt))
      gl.uniform1f(at.uHalf, half)
      gl.uniform1f(at.uBridge, joined ? bridge : 0)
      gl.uniform1f(at.uThick, mix(mix(0.062, 0.2, melt) * ramp(bridge, 0, 0.3), -0.3, settle))
      gl.uniform1f(at.uBody, mix(0, mix(1.2, 0.78, run), ramp(stage, 1.0, 1.7)))
      gl.uniform1f(at.uRipple, mix(0.34, 0.035, settle) * melt)
      gl.uniform1f(at.uRing, run)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext()
    },
  }
}
