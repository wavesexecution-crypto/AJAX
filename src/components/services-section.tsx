import { useEffect, useRef, useState } from "react"
import { SERVICES } from "@/data/services"
import { useContactPopup } from "@/lib/contact-popup"
import { createLivingMetal, createPacer, type LivingMetal } from "@/lib/living-metal"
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
    // A lighter picture on machines that can't keep up.
    let pacer = createPacer()
    let level = 0
    let resized = true
    /** Where the canvas was last placed. */
    let placed = ""
    const aim = { x: 0, y: 0, force: 0 }
    const pointer = { x: 0, y: 0, force: 0 }

    const position = () => {
      const travel = track.offsetHeight - stage.offsetHeight
      return clamp(-track.getBoundingClientRect().top / travel) * (STOPS - 1)
    }

    const render = (now: number) => {
      frame = requestAnimationFrame(render)
      if (resized) size = { width: stage.clientWidth, height: stage.clientHeight }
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
      level = pacer(gap)
      // Placing wipes the drawing, so it happens only right before the next one, and only when something moved.
      const spot = [width, height, center.x, center.y, unit, level].join()
      if (resized || spot !== placed) metal?.place({ width, height, center, reach: unit * 3.1, level })
      resized = false
      placed = spot
      metal?.draw({
        stage: shown,
        time,
        center,
        unit,
        lean: { x: pointer.x * 2 - 1, y: pointer.y * 2 - 1 },
        touch: { x: (pointer.x * width - center.x) / unit, y: (center.y - pointer.y * height) / unit, force: pointer.force },
      })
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
      if (canvas) return
      const mine = canvas = document.createElement("canvas")
      mine.addEventListener("webglcontextlost", (event) => event.preventDefault())
      // The words follow the scroll from the first moment; the metal joins them when it is ready.
      last = performance.now()
      frame = requestAnimationFrame(render)
      const asked = last
      createLivingMetal(mine).then((made) => {
        // Scrolled away in the meantime.
        if (canvas !== mine) return made?.dispose()
        if (!made) {
          stop()
          setPlain(true)
          return
        }
        metal = made
        holder.append(mine)
        if (performance.now() - asked > 100) mine.animate({ opacity: [0, 1] }, 700)
        pacer = createPacer()
        resized = true
      })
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
