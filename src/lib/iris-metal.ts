import { edgesPlaced } from "@/lib/liquid-metal"
import { createLivingMetal, type LivingMetal } from "@/lib/living-metal"

interface Ready {
  canvas: HTMLCanvasElement
  metal: LivingMetal
}

// Preparing the metal takes a moment, so it is done once, early, and kept between openings.
let ready: Promise<Ready | null> | null = null

export async function prepareIris(): Promise<Ready | null> {
  const made = await (ready ??= make())
  if (!made?.canvas.getContext("webgl2")?.isContextLost()) return made
  return (ready = make())
}

async function make(): Promise<Ready | null> {
  const canvas = document.createElement("canvas")
  // The page comes first; building both at once makes it stutter.
  await edgesPlaced()
  const metal = await createLivingMetal(canvas)
  if (!metal) return null
  // One tiny unseen frame, so the first real one appears without a pause.
  metal.place({ width: 8, height: 8, center: { x: 4, y: 4 }, reach: 8, level: 0 })
  metal.draw({ stage: 2, time: 0, center: { x: 4, y: 4 }, unit: 3, lean: { x: 0, y: 0 }, touch: { x: 0, y: 0, force: 0 } })
  return { canvas, metal }
}
