import { liquidMetalFragmentShader, ShaderMount } from "@paper-design/shaders"
// Not offered by the package itself, and the early build only helps if it is exactly the same.
import { vertexShaderSource } from "../../node_modules/@paper-design/shaders/dist/vertex-shader.js"
import { built, inTurn, startProgram } from "@/lib/build-aside"

export interface MetalEdge {
  setSpeed: (speed: number) => void
  dispose: () => void
}

let ready: Promise<void> | null = null

/** Has the browser build the metal once, to one side. Every edge after that reuses its work. */
async function build() {
  const gl = document.createElement("canvas").getContext("webgl2", { antialias: false, depth: false, stencil: false })
  if (!gl) return
  const program = startProgram(gl, vertexShaderSource, liquidMetalFragmentShader)
  if (program) gl.linkProgram(program)
  await built(gl, [program])
  // The browser only keeps the finished work for others once it has been collected and used.
  if (program && gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.useProgram(program)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  // Given back shortly after, as a page may only hold a few of these.
  setTimeout(() => gl.getExtension("WEBGL_lose_context")?.loseContext(), 4000)
}

// One new edge per frame, so a page full of them never arrives in a single jolt.
let turn: Promise<unknown> = Promise.resolve()
/** Resolves when every edge asked for so far is in place. */
export const edgesPlaced = () => turn
const nextFrame = () => new Promise((done) => requestAnimationFrame(done))

/** Fills an element with live liquid metal as soon as the browser is ready to draw it. */
export function mountLiquidMetal(element: HTMLElement, uniforms: Record<string, number>, speed: number): MetalEdge {
  let mount: ShaderMount | null = null
  let gone = false
  const asked = performance.now()
  const place = () => {
    if (gone) return
    try {
      mount = new ShaderMount(element, liquidMetalFragmentShader, uniforms, undefined, speed)
      if (performance.now() - asked > 150) element.animate({ opacity: [0, 1] }, 500)
    } catch (error) {
      console.error("Liquid metal shader failed:", error)
    }
    return nextFrame()
  }
  turn = turn.then(() => (gone ? undefined : (ready ??= inTurn(build)))).then(place)
  return {
    setSpeed(next) {
      speed = next
      mount?.setSpeed(next)
    },
    dispose() {
      gone = true
      mount?.dispose()
      mount = null
    },
  }
}
