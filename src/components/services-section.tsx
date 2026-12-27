import { useEffect, useRef, useState } from "react"
import { SERVICES } from "@/data/services"
import { useContactPopup } from "@/lib/contact-popup"
import { createLivingMetal, type LivingMetal } from "@/lib/living-metal"
import { cn } from "@/lib/utils"

const PROMISE = "We plan the system, design it properly, then make it run itself."
/** The opening line, then one stop for each service. */
const STOPS = SERVICES.length + 1

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
const ease = (value: number) => value * value * (3 - 2 * value)

/** Rests at each stop for a moment, so there is time to read before the metal moves on. */
function withRests(position: number) {
  const stop = Math.floor(position)
  return stop + ease(clamp((position - stop - 0.16) / 0.68))
}

/**
 * One body of liquid metal that scrolling takes through the three services:
 * loose drops join into a frame, the frame melts into a single form, and the
 * form starts running by itself.
 */
export function ServicesSection() {
  const openContact = useContactPopup()
  const trackRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const metalRef = useRef<HTMLDivElement>(null)
  const words = useRef<(HTMLDivElement | null)[]>([])
  // Where the metal can't be drawn, the words are simply listed.
  const [plain, setPlain] = useState(false)

  useEffect(() => {
    const track = trackRef.current
    const stage = stageRef.current
    const holder = metalRef.current
    if (plain || !track || !stage || !holder) return

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)")
    const wide = window.matchMedia("(min-width: 64rem), (min-width: 40rem) and (orientation: landscape)")
    let metal: LivingMetal | null = null
    let canvas: HTMLCanvasElement | null = null
    let frame = 0
    let last = 0
    let time = 20
    let shown = -1
    let size = { width: 0, height: 0 }
    // Drawn a little softer on machines that can't keep up.
    let quality = 1
    let pace = 0
    let counted = 0
    let before = 0
    let settled = false
    let resized = true
    const aim = { x: 0, y: 0, force: 0 }
    const pointer = { x: 0, y: 0, force: 0 }

    const position = () => {
      const travel = track.offsetHeight - stage.offsetHeight
      return clamp(-track.getBoundingClientRect().top / travel) * (STOPS - 1)
    }

    const fit = () => {
      size = { width: stage.clientWidth, height: stage.clientHeight }
      const density = Math.min(window.devicePixelRatio || 1, 2)
      const budget = Math.sqrt(1_500_000 / Math.max(1, size.width * size.height))
      metal?.resize(size.width, size.height, Math.min(density, budget) * quality)
    }

    const render = (now: number) => {
      frame = requestAnimationFrame(render)
      // Resizing wipes the drawing, so it happens only right before the next one.
      if (resized) fit()
      resized = false
      const gap = now - last
      last = now
      const step = Math.min(gap, 50) / 1000
      time += step * (calm.matches ? 0.45 : 1)

      const target = withRests(position())
      shown = shown < 0 ? target : shown + (target - shown) * (1 - Math.exp(-step * 7))
      for (const key of ["x", "y", "force"] as const) pointer[key] += (aim[key] - pointer[key]) * (1 - Math.exp(-step * 6))

      words.current.forEach((element, index) => {
        if (!element) return
        const away = shown - index
        const seen = ease(clamp(1.7 - Math.abs(away) * 3.6))
        element.style.opacity = String(seen)
        element.style.visibility = seen > 0 ? "visible" : "hidden"
        element.style.transform = calm.matches ? "" : `translateY(${-away * 90}px)`
      })

      const { width, height } = size
      // Fully black here, so the site background behind can stop drawing.
      const box = track.getBoundingClientRect()
      document.documentElement.toggleAttribute("data-backdrop-covered", box.top < -0.46 * height && box.bottom > 1.46 * height)
      const side = wide.matches
      // Stacked, the metal gets the space between the heading and the tallest words.
      const roof = height < 640 ? 64 : 150
      const floor = Math.min(...words.current.map((element) => element?.offsetTop ?? height))
      const unit = side ? Math.min(width * 0.115, height * 0.2) : Math.min(width * 0.2, (floor - roof) / 4.4)
      const center = side ? { x: width * 0.735, y: height * 0.52 } : { x: width * 0.5, y: (floor + roof) / 2 }
      metal?.draw({
        stage: shown,
        time,
        center,
        unit,
        lean: { x: pointer.x * 2 - 1, y: pointer.y * 2 - 1 },
        touch: { x: (pointer.x * width - center.x) / unit, y: (center.y - pointer.y * height) / unit, force: pointer.force },
      })

      // Every 45 frames, see whether a softer drawing would help, and take it back if it did not.
      if (settled || gap > 200) return
      pace += gap
      if (++counted < 45) return
      const average = pace / counted
      pace = counted = 0
      if (before && average > before * 0.88) {
        quality /= 0.8
        settled = true
        resized = true
      } else if (average > 26 && quality > 0.6) {
        before = average
        quality *= 0.8
        resized = true
      } else before = 0
    }

    const stop = () => {
      cancelAnimationFrame(frame)
      document.documentElement.removeAttribute("data-backdrop-covered")
      metal?.dispose()
      canvas?.remove()
      metal = null
      canvas = null
    }

    const start = () => {
      if (metal) return
      canvas = document.createElement("canvas")
      canvas.className = "size-full"
      canvas.addEventListener("webglcontextlost", (event) => event.preventDefault())
      metal = createLivingMetal(canvas)
      if (!metal) {
        stop()
        setPlain(true)
        return
      }
      holder.append(canvas)
      resized = true
      pace = counted = before = 0
      last = performance.now()
      frame = requestAnimationFrame(render)
    }

    // Browsers allow only a few live drawings per page, so this one exists only near the screen.
    const observer = new IntersectionObserver((entries) => (entries[entries.length - 1].isIntersecting ? start() : stop()), { rootMargin: "50% 0px" })
    observer.observe(track)
    const resize = new ResizeObserver(() => { resized = true })
    resize.observe(stage)

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return
      const box = stage.getBoundingClientRect()
      aim.x = clamp((event.clientX - box.left) / box.width)
      aim.y = clamp((event.clientY - box.top) / box.height)
      // Appears under the pointer rather than flying in from a corner.
      if (pointer.force < 0.02) Object.assign(pointer, { x: aim.x, y: aim.y })
      aim.force = 1
    }
    const onLeave = () => { aim.force = 0 }
    stage.addEventListener("pointermove", onMove)
    stage.addEventListener("pointerleave", onLeave)

    return () => {
      observer.disconnect()
      resize.disconnect()
      stage.removeEventListener("pointermove", onMove)
      stage.removeEventListener("pointerleave", onLeave)
      stop()
    }
  }, [plain])

  const panel = plain ? "py-10" : "absolute inset-x-6 bottom-24 will-change-[opacity,transform] beside:inset-x-12 beside:inset-y-0 beside:flex beside:w-[46%] beside:flex-col beside:justify-center"
  const large = "text-balance font-serif font-light tracking-tight text-white"

  return (
    <section id="services" className="relative">
      {/* Keyed so the plain list starts fresh, without anything the animation had set. */}
      <div key={plain ? "plain" : "scene"} ref={trackRef} className={cn("bg-[linear-gradient(transparent,#000_45svh,#000_calc(100%-45svh),transparent)]", !plain && "h-[440svh]")}>
        <div ref={stageRef} className={plain ? "px-6 pt-24 lg:px-12" : "sticky top-0 h-svh overflow-hidden"}>
          <div ref={metalRef} aria-hidden="true" className="absolute inset-0" />
          <h2 className={cn("text-3xl font-serif font-light text-white", !plain && "absolute left-6 top-24 beside:left-12 [@media(max-height:639px)]:sr-only")}>Services</h2>

          <div ref={(element) => { words.current[0] = element }} className={panel}>
            <p className={cn(large, "text-[clamp(38px,5vw,84px)] leading-[1.06]")}>{PROMISE}</p>
          </div>
          {SERVICES.map((service, index) => (
            <div key={service.id} ref={(element) => { words.current[index + 1] = element }} className={panel} style={plain ? undefined : { opacity: 0 }}>
              <h3 className={cn(large, "text-[clamp(42px,6.2vw,104px)] leading-none")}>{service.name}</h3>
              <p className="mt-5 max-w-[34ch] text-[17px] leading-relaxed text-white/75 lg:mt-8 lg:text-[20px]">{service.description}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="relative flex flex-wrap items-center gap-x-8 gap-y-5 px-6 lg:px-12">
        <p className="text-[clamp(24px,2.4vw,34px)] font-serif font-light text-white">Building something new, or fixing something old?</p>
        <button
          type="button"
          onClick={openContact}
          className="h-12 cursor-pointer rounded-full bg-white px-6 text-[15px] font-medium text-black transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
        >
          Talk to us
        </button>
      </div>
    </section>
  )
}
