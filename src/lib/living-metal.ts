/**
 * A single body of liquid metal, drawn by marching rays through a distance
 * field. `stage` runs 0–3 and is the only thing the page controls:
 *   0 loose drops   1 a joined frame   2 one solid body   3 a body with running rings
 *
 * Each frame is drawn twice. A tiny scout picture first finds, for every small
 * tile of the screen, how far its rays can safely skip and which tiles are
 * empty. The real picture then draws the rest at the screen's own resolution.
 *
 * Its edges are smooth because every pixel knows its own size: outlines cover
 * a pixel partly, and each pixel mirrors as much of the studio as it really
 * holds, so lines finer than a pixel fade instead of breaking into dots.
 */

/** Side of a scout tile, in pixels of the real picture. */
const TILE = 8

const VERTEX = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`

/** The shape itself, shared by both pictures. */
const SHAPE = `#version 300 es
precision highp float;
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

const vec3 EYE = vec3(0.0, 0.0, 6.5);

/** The ray through a point of the picture, turned into the metal's own space. */
void aim(vec2 pixel, out vec3 ray, out float away) {
  vec3 d = vec3((pixel - uCenter) / uUnit, -EYE.z);
  away = length(d);
  ray = d / away;
}`

const SCOUT = `${SHAPE}

void main() {
  vec3 ray;
  float away;
  aim(gl_FragCoord.xy * ${TILE}.0, ray, away);
  // Wide enough to hold every ray of the tile, and a little of its neighbours.
  float cone = (${TILE}.0 * 0.75 + 2.0) / (uUnit * away);
  float reach = uReach + cone * 9.0;
  float b = dot(EYE, ray);
  float inside = b * b - dot(EYE, EYE) + reach * reach;
  color = vec4(0.0);
  if (inside <= 0.0) return;
  float span = sqrt(inside);
  float t = -b - span;
  float end = -b + span;
  vec3 o = uTurn * EYE;
  vec3 r = uTurn * ray;
  for (int i = 0; i < 56; i++) {
    float d = field(o + r * t);
    float wide = cone * t;
    if (d < wide * 1.2) break;
    t += (d - wide) * 0.86;
    if (t > end) return;
  }
  // Two bytes hold the distance; the third says there is something here.
  float code = floor(clamp((t - 3.0) / 8.0, 0.0, 1.0) * 65535.0);
  color = vec4(floor(code / 256.0) / 255.0, mod(code, 256.0) / 255.0, 1.0, 1.0);
}`

const FRAGMENT = `${SHAPE}

uniform sampler2D uScout;

/** The area under smoothstep(0.0, 1.0, x) up to x. */
vec3 area(vec3 x) {
  vec3 c = clamp(x, 0.0, 1.0);
  return c * c * c * (1.0 - 0.5 * c) + max(x - 1.0, 0.0);
}

/** smoothstep(a, b, x) averaged over a stretch of x. */
vec3 soft(float a, float b, vec3 x, float stretch) {
  float around = 0.5 * stretch / (b - a);
  x = (x - a) / (b - a);
  return (area(x + around) - area(x - around)) / (2.0 * around);
}

/**
 * The dark studio the metal reflects: one large light above, a thin horizon, a
 * strip to the side. Red, green and blue each look in a slightly shifted
 * direction. "stretch" is how much of the studio one pixel mirrors.
 */
vec3 studio(vec3 d, vec3 shift, float stretch) {
  vec3 y = d.y + shift + 0.16 * sin(d.x * 2.6 + uTime * 0.23) + 0.10 * sin(d.z * 3.7 - uTime * 0.19);
  vec3 light = 0.012 + 0.10 * smoothstep(-0.2, -1.0, y);
  light += 1.25 * (soft(0.30, 0.38, y, stretch) - soft(0.45, 1.05, y, stretch));
  light += 0.75 * (soft(-0.04, 0.0, y, stretch) - soft(0.035, 0.075, y, stretch));
  light += 0.55 * max(soft(0.62, 0.68, d.x + shift, stretch) - soft(0.78, 0.98, vec3(d.x), stretch), 0.0) * smoothstep(-0.9, 0.0, y);
  light += 0.30 * soft(0.70, 0.95, shift - d.x, stretch);
  return light;
}

/** One layer of metal at p, seen along r. "pixel" is the size of a pixel there. */
vec3 shine(vec3 p, vec3 r, float d, float pixel) {
  vec2 e = vec2(1.0, -1.0) * 0.0025;
  // The four corners of a small tetrahedron. A loop, because writing the shape out four times is slow to prepare.
  vec3 n = vec3(0.0);
  float around = 0.0;
  for (int i = min(uLoose, 0); i < 4; i++) {
    vec3 corner = e.x * (2.0 * vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) - 1.0);
    float there = field(p + corner);
    n += corner * there;
    around += there;
  }
  n = normalize(n);
  // How tightly the metal curves here.
  float curve = abs(around - 4.0 * d) / (2.0 * e.x * e.x);
  // At an outline a pixel holds more than the very edge, so it is drawn as the metal just inside.
  float facing = dot(n, -r);
  float least = min(sqrt(pixel * curve), 0.7);
  if (facing < least) {
    vec3 side = normalize(n + r * facing);
    n = side * sqrt(1.0 - least * least) - r * least;
    facing = least;
  }
  float stretch = clamp(pixel * curve / facing, 0.004, 1.2);
  vec3 bounce = reflect(r, n) * uTurn;
  float rim = pow(1.0 - facing, 3.0);
  // Red and blue bend a little differently, most of all near the rim.
  float split = 0.012 + 0.035 * rim;
  vec3 metal = studio(bounce, vec3(split, 0.0, -split), stretch);
  float shade = 0.45 + 0.55 * clamp(field(p + n * 0.22) / 0.22, 0.0, 1.0);
  metal = metal * shade + rim * 0.22;
  return 1.0 - exp(-metal * 1.7);
}

void main() {
  color = vec4(0.0);
  vec4 scout = texelFetch(uScout, ivec2(gl_FragCoord.xy) / ${TILE}, 0);
  if (scout.b < 0.5) return;
  float t = 3.0 + 8.0 * (floor(scout.r * 255.0 + 0.5) * 256.0 + floor(scout.g * 255.0 + 0.5)) / 65535.0;

  vec3 ray;
  float away;
  aim(gl_FragCoord.xy, ray, away);
  float middle = -dot(EYE, ray);
  float inside = middle * middle - dot(EYE, EYE) + uReach * uReach;
  if (inside <= 0.0) return;
  float end = middle + sqrt(inside);
  // Marched in the metal's own space, so only the ray turns.
  vec3 o = uTurn * EYE;
  vec3 r = uTurn * ray;
  // The size of a pixel at distance 1.
  float pixel = 1.0 / (uUnit * away);

  // The closest call so far, and the one before the ray slipped past an outline and went on.
  float near = 1.0;
  float nearAt = t;
  float edge = 1.0;
  float edgeAt = 0.0;
  bool hit = false;
  for (int i = 0; i < 72; i++) {
    float d = field(o + r * t);
    if (d < near) { near = d; nearAt = t; }
    else if (edgeAt == 0.0 && near < pixel * t && d > pixel * t * 2.0) { edge = near; edgeAt = nearAt; near = d; nearAt = t; }
    if (d < pixel * t * 0.25) { hit = true; break; }
    t += d * 0.86;
    if (t > end) break;
  }
  float back = hit ? 1.0 : smoothstep(pixel * nearAt * 1.2, 0.0, near);
  float front = edgeAt > 0.0 ? smoothstep(pixel * edgeAt * 1.2, 0.0, edge) : 0.0;
  // Usually one layer; two where an outline crosses metal further back.
  int layers = front > 0.0 ? 2 : 1;
  for (int layer = 0; layer < layers; layer++) {
    float cover = layer == 0 ? back * (1.0 - front) : front;
    if (cover <= 0.0) continue;
    float at = layer == 0 ? nearAt : edgeAt;
    color += vec4(shine(o + r * at, r, layer == 0 ? near : edge, pixel * at), 1.0) * cover;
  }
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
const UNIFORMS = ["uCenter", "uUnit", "uTime", "uTurn", "uDrops", "uLoose", "uCorner", "uReach", "uTouch", "uBlend", "uHalf", "uBridge", "uThick", "uBody", "uRipple", "uRing"] as const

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
  /** Middle of the metal, in CSS pixels from the top left of the stage. */
  center: { x: number; y: number }
  /** CSS pixels per unit; the metal is about 4.6 units wide. */
  unit: number
  /** -1 to 1 across the stage, for a slight lean towards the pointer. */
  lean: { x: number; y: number }
  /** Pointer in units from the center, and how present it is (0–1). */
  touch: { x: number; y: number; force: number }
}

/** The part of the stage the metal can reach, so nothing is spent on the empty rest. */
export interface Spot {
  /** Size of the stage, in CSS pixels. */
  width: number
  height: number
  /** Middle of the metal and how far it can get from there, in CSS pixels. */
  center: { x: number; y: number }
  reach: number
  /** 0 is the finest picture; each level up is lighter to draw. */
  level: number
}

export interface LivingMetal {
  draw: (scene: Scene) => void
  place: (spot: Spot) => void
  dispose: () => void
}

/** The share of the screen's own resolution to draw at each level. Edges are smooth at every one. */
const LEVELS = [1, 0.8, 0.65, 0.5]
/** Most pixels ever drawn, for very large or very dense screens. */
const BUDGET = 2_200_000

/**
 * Watches the pace and answers with the level to draw at. Only a lasting
 * slowdown counts, never a single hiccup, and a lighter picture that turns out
 * not to help is taken back.
 */
export function createPacer() {
  let gaps: number[] = []
  let level = 0
  let before = 0
  let settled = false
  return (gap: number) => {
    // A long gap means the page was away, not that drawing is slow.
    if (settled || gap > 200) return level
    if (gaps.push(gap) < 45) return level
    const pace = gaps.sort((a, b) => a - b)[22]
    gaps = []
    if (before && pace > before * 0.88) {
      level--
      settled = true
    } else if (pace > 26 && level < LEVELS.length - 1) {
      before = pace
      level++
    } else before = 0
    return level
  }
}

/**
 * Gives null where the browser can't draw it. The canvas positions itself inside
 * the stage. Preparing takes about a second on a first visit, so the browser does
 * it to one side while the page carries on.
 */
export async function createLivingMetal(canvas: HTMLCanvasElement): Promise<LivingMetal | null> {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, powerPreference: "high-performance" })
  if (!gl) return null
  canvas.style.position = "absolute"

  const build = (fragment: string) => {
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)
      if (!shader) return null
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.bindAttribLocation(program, 0, "position")
    gl.linkProgram(program)
    return program
  }
  // Both are started before either is waited for, so they can be prepared side by side.
  const programs = [build(SCOUT), build(FRAGMENT)]
  // Asking for a result too early would make the whole page wait for it.
  const aside = gl.getExtension("KHR_parallel_shader_compile")
  if (aside) {
    const busy = () => programs.some((program) => program && gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR) === false)
    while (busy()) await new Promise((done) => setTimeout(done, 30))
  }
  const passes: { program: WebGLProgram; at: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null> }[] = []
  for (const program of programs) {
    if (!program) return null
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.error("Living metal failed:", gl.getProgramInfoLog(program))
      return null
    }
    passes.push({ program, at: Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as (typeof passes)[number]["at"] })
  }
  const [scout, picture] = passes

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  const map = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, map)
  for (const side of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, side, gl.NEAREST)
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE)
  const tiles = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, tiles)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0)
  let across = 1
  let down = 1

  const drops = new Float32Array(32)
  let scale = 1
  let corner = { x: 0, y: 0 }

  return {
    place({ width, height, center, reach, level }) {
      const ratio = window.devicePixelRatio || 1
      // Whole screen pixels, so the picture lands on them exactly instead of being smeared between two.
      const left = Math.max(0, Math.floor((center.x - reach) * ratio))
      const top = Math.max(0, Math.floor((center.y - reach) * ratio))
      const wide = Math.max(1, Math.min(Math.round(width * ratio), Math.ceil((center.x + reach) * ratio)) - left)
      const tall = Math.max(1, Math.min(Math.round(height * ratio), Math.ceil((center.y + reach) * ratio)) - top)
      // Never coarser than most of a CSS pixel, however dense the screen.
      const fine = Math.min(1, 3 / ratio, Math.sqrt(BUDGET / (wide * tall)))
      const part = Math.min(fine, Math.max(fine * LEVELS[level], 0.8 / ratio))
      canvas.width = Math.max(1, Math.round(wide * part))
      canvas.height = Math.max(1, Math.round(tall * part))
      Object.assign(canvas.style, { left: `${left / ratio}px`, top: `${top / ratio}px`, width: `${wide / ratio}px`, height: `${tall / ratio}px` })
      corner = { x: left / ratio, y: top / ratio }
      scale = ratio * part

      across = Math.ceil(canvas.width / TILE)
      down = Math.ceil(canvas.height / TILE)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, across, down, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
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

      for (const { program, at } of [scout, picture]) {
        const scouting = program === scout.program
        gl.bindFramebuffer(gl.FRAMEBUFFER, scouting ? tiles : null)
        gl.viewport(0, 0, scouting ? across : canvas.width, scouting ? down : canvas.height)
        gl.useProgram(program)
        gl.uniform2f(at.uCenter, (center.x - corner.x) * scale, canvas.height - (center.y - corner.y) * scale)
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
      }
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext()
    },
  }
}
