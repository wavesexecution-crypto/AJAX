import { useEffect, useRef } from "react"
import { prepareIris } from "@/lib/iris-metal"
import { createPacer, type LivingMetal } from "@/lib/living-metal"
import { calm } from "@/lib/popup-motion"

export type Mood = "resting" | "thinking" | "making" | "done"

/** Where the metal heads in each mood. See living-metal.ts for what the numbers look like. */
const STAGE: Record<Mood, (seconds: number) => number> = {
  resting: () => 2,
  thinking: (seconds) => 1.68 + 0.1 * Math.sin(seconds * 1.7),
  // Comes apart into a frame and melts together again, over and over.
  making: (seconds) => 1.42 - 0.44 * Math.cos(seconds * 1.15),
  done: () => 3,
}

interface IrisOrbProps {
  mood: Mood
  /** Each new value sends one ripple through the metal, such as when an answer is given. */
  ripple: number
}

/** Iris, as one calm drop of living metal that shows what it is doing. Fills its parent; decoration only. */
export function IrisOrb({ mood, ripple }: IrisOrbProps) {
  const holderRef = useRef<HTMLDivElement>(null)
  const moodRef = useRef({ mood, since: 0 })
  const kick = useRef(0)

  useEffect(() => { moodRef.current = { mood, since: performance.now() } }, [mood])
  useEffect(() => { if (ripple) kick.current = 1 }, [ripple])

  useEffect(() => {
    const holder = holderRef.current
    if (!holder) return
    const beside = window.matchMedia("(min-width: 64rem), (min-width: 40rem) and (orientation: landscape)")
    const pace = calm() ? 0.45 : 1
    let canvas: HTMLCanvasElement | null = null
    let metal: LivingMetal | null = null
    let closed = false
    let frame = 0
    let last = 0
    let time = 20
    let stage = 2
    let speed = 0
    let size = { width: 0, height: 0 }
    let resized = true
    // Slower graphics get a lighter picture rather than a jerky one.
    const pacer = createPacer()
    let level = 0

    const render = (now: number) => {
      frame = requestAnimationFrame(render)
      const gap = now - last
      const step = Math.min(gap, 50) / 1000
      last = now
      // Under another popup there is nothing to see, so hold still.
      if (document.querySelectorAll("dialog[open]").length > 1) return
      time += step * pace
      const wanted = pacer(gap)
      if (wanted !== level) {
        level = wanted
        resized = true
      }
      if (resized) size = { width: holder.clientWidth, height: holder.clientHeight }
      kick.current *= Math.exp(-step * 3.2)
      const { mood: now_, since } = moodRef.current
      const target = STAGE[now_](((now - since) / 1000) * pace) - 0.42 * kick.current
      // A soft spring, so every change of mind has weight.
      speed += ((target - stage) * 16 - speed * 7.5) * step
      stage = Math.min(3, Math.max(0.9, stage + speed * step))

      const { width, height } = size
      const side = beside.matches
      // The rings reach further than the orb, so it steps back to make room.
      const room = 1 - 0.2 * Math.max(0, stage - 2)
      const center = side ? { x: width * 0.775, y: height * 0.5 } : { x: width * 0.5, y: Math.max(64 + height * 0.09, height * 0.18) }
      const unit = side ? Math.min(width * 0.1, height * 0.19) : Math.min(width * 0.15, height * 0.055)
      // Placing wipes the drawing, so it happens only right before the next one.
      if (resized) metal?.place({ width, height, center, reach: unit * 2.2, level })
      resized = false
      metal?.draw({
        stage,
        time,
        center,
        unit: room * unit,
        lean: { x: 0, y: 0 },
        touch: { x: 0, y: 0, force: 0 },
      })
    }
    const observer = new ResizeObserver(() => { resized = true })
    observer.observe(holder)
    const asked = performance.now()
    prepareIris().then((ready) => {
      if (closed || !ready) return
      ;({ canvas, metal } = ready)
      holder.append(canvas)
      // Usually ready long before; a visitor who was faster sees it fade in.
      if (performance.now() - asked > 100) canvas.animate({ opacity: [0, 1] }, 700)
      last = performance.now()
      frame = requestAnimationFrame(render)
    })
    // The page's own moving background is hidden behind this, so it can rest.
    document.documentElement.setAttribute("data-backdrop-covered", "")
    return () => {
      closed = true
      document.documentElement.removeAttribute("data-backdrop-covered")
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas?.remove()
    }
  }, [])

  return <div ref={holderRef} aria-hidden="true" className="pointer-events-none absolute inset-0" />
}
