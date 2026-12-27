import { createLivingMetal, type LivingMetal } from "@/lib/living-metal"

interface Ready {
  canvas: HTMLCanvasElement
  metal: LivingMetal
}

// Preparing the metal takes a moment, so it is done once, early, and kept between openings.
let ready: Ready | null = null

export function prepareIris() {
  if (ready?.canvas.getContext("webgl2")?.isContextLost()) ready = null
  if (ready) return ready
  const canvas = document.createElement("canvas")
  canvas.className = "size-full"
  const metal = createLivingMetal(canvas)
  if (!metal) return null
  // One tiny unseen frame, so the first real one appears without a pause.
  metal.resize(8, 8, 1)
  metal.draw({ stage: 2, time: 0, center: { x: 4, y: 4 }, unit: 3, lean: { x: 0, y: 0 }, touch: { x: 0, y: 0, force: 0 } })
  ready = { canvas, metal }
  return ready
}
