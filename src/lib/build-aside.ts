type Gl = WebGLRenderingContext | WebGL2RenderingContext

/**
 * The browser can build drawing programs to one side while the page carries on,
 * which matters on a first visit, when each one can take a second or more. It
 * still stops the page if it is asked for anything while it is busy, so builds
 * take turns, and the first one waits until the graphics chip is awake.
 */
let line: Promise<unknown> = wake()

/** Starting the graphics chip takes half a second. Done from a worker, the page does not wait for it. */
function wake() {
  return new Promise<void>((done) => {
    // Never held up by a browser that can't do this.
    const enough = setTimeout(done, 3000)
    try {
      const code = "try { new OffscreenCanvas(1, 1).getContext('webgl2')?.finish() } catch {} postMessage(0)"
      const address = URL.createObjectURL(new Blob([code], { type: "text/javascript" }))
      const worker = new Worker(address)
      worker.onmessage = worker.onerror = () => {
        worker.terminate()
        URL.revokeObjectURL(address)
        clearTimeout(enough)
        done()
      }
    } catch {
      clearTimeout(enough)
      done()
    }
  })
}

/** Runs a build when the ones before it are finished. Everything it needs from the browser is asked for inside. */
export function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const mine = line.then(job)
  line = mine.catch(() => undefined)
  return mine
}

/** Starts building a program without waiting for it. Link it, then await `built`. */
export function startProgram(gl: Gl, vertex: string, fragment: string) {
  // Switched on before linking, or asking for progress makes the page wait too.
  gl.getExtension("KHR_parallel_shader_compile")
  const program = gl.createProgram()
  if (!program) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  return program
}

/** Resolves once linked programs are ready to use. */
export async function built(gl: Gl, programs: (WebGLProgram | null)[]) {
  const aside = gl.getExtension("KHR_parallel_shader_compile")
  if (!aside) return
  gl.flush()
  const busy = () => programs.some((program) => program && gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR) === false)
  do await new Promise((done) => setTimeout(done, 30))
  while (busy())
}
