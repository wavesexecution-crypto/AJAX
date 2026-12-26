import { useEffect, useLayoutEffect, useRef, type RefObject } from "react"
import { LiquidMetalLine } from "@/components/ui/liquid-metal-border"

/** Timings in milliseconds. Each bar's journey: bead up, fall, splash into a line, raise its word. */
const FALL = 440
const LINE_AT = 350
const LINE = 420
const WORD_AT = 440
const WORD = 380
const STAGGER = 70
/** Closing replays the same journey backwards, this much faster. */
const CLOSE_RATE = -1.8

function replay(animation: Animation, rate: number) {
  animation.playbackRate = rate
  animation.play()
}

interface PhoneMenuProps {
  items: readonly { id: string; label: string }[]
  /** Turning this off plays the closing animation; `onClosed` follows. */
  open: boolean
  /** The three bars of the menu icon, top to bottom. */
  bars: RefObject<(HTMLSpanElement | null)[]>
  onSelect: (id: string) => void
  onDismiss: () => void
  onClosed: () => void
}

/**
 * Full-screen phone menu made from its own icon. The three bars melt into
 * drops, fall, and spread into the live metal lines the three links stand
 * on. Mount it to open it and unmount it on `onClosed`.
 */
export function PhoneMenu({ items, open, bars, onSelect, onDismiss, onClosed }: PhoneMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const animations = useRef<Animation[]>([])
  const openRef = useRef(open)
  const onClosedRef = useRef(onClosed)
  useEffect(() => { onClosedRef.current = onClosed }, [onClosed])

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const total = WORD_AT + WORD + STAGGER * (items.length - 1)
    // Every animation lasts the full journey, so playing them all backwards stays in step.
    const play = (el: Element, frames: Keyframe[], delay: number, duration: number, easing = "linear") => {
      const animation = el.animate(frames, { delay, duration, endDelay: total - delay - duration, easing, fill: "both" })
      animations.current.push(animation)
      return animation
    }

    const fade = play(root, [{ opacity: 0 }, { opacity: 1 }], 0, 220, "ease-out")
    fade.onfinish = () => { if (!openRef.current) onClosedRef.current() }

    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const origin = root.getBoundingClientRect()
      const drops = root.querySelectorAll<HTMLElement>("[data-drop]")
      const lines = root.querySelectorAll<HTMLElement>("[data-line]")
      const words = root.querySelectorAll<HTMLElement>("[data-word]")
      lines.forEach((line, i) => {
        const bar = bars.current[i]?.getBoundingClientRect()
        if (!bar) return
        const target = line.getBoundingClientRect()
        const x = bar.left + bar.width / 2 - origin.left
        const top = bar.top + bar.height / 2 - origin.top
        const bottom = target.top + target.height / 2 - origin.top
        // The lowest bar leaves first, so no drop falls through another.
        const delay = (lines.length - 1 - i) * STAGGER
        const shape = (y: number, width: number, height: number, rest: Keyframe = {}): Keyframe => ({
          transform: `translate(${x}px, ${y}px) translate(-50%, -50%)`, width: `${width}px`, height: `${height}px`, ...rest,
        })
        play(drops[i], [
          shape(top, bar.width, bar.height, { opacity: 1, easing: "cubic-bezier(.5,0,.3,1)" }),
          shape(top, 9, 9, { opacity: 1, offset: 0.3, easing: "cubic-bezier(.6,0,.9,.6)" }),
          shape(top + (bottom - top) * 0.7, 5, 26, { opacity: 1, offset: 0.68, easing: "linear" }),
          shape(bottom, 7, 10, { opacity: 1, offset: 0.8, easing: "ease-out" }),
          shape(bottom, 44, 2, { opacity: 1, offset: 0.97 }),
          shape(bottom, 44, 2, { opacity: 0 }),
        ], delay, FALL)
        const transformOrigin = `${x + origin.left - target.left}px 50%`
        play(line, [{ transform: "scaleX(0)", transformOrigin }, { transform: "scaleX(1)", transformOrigin }], delay + LINE_AT, LINE, "cubic-bezier(.16,1,.3,1)")
        play(words[i], [{ transform: "translateY(110%)" }, { transform: "translateY(0)" }], delay + WORD_AT, WORD, "cubic-bezier(.2,.9,.25,1)")
      })
    }
    return () => {
      animations.current.forEach((animation) => animation.cancel())
      animations.current = []
    }
  }, [bars, items])

  // Works mid-flight too: a second tap turns the drops around where they are.
  useEffect(() => {
    openRef.current = open
    if (!open) {
      animations.current.forEach((animation) => replay(animation, CLOSE_RATE))
      return
    }
    for (const animation of animations.current) {
      if (animation.playbackRate < 0) replay(animation, 1)
    }
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"
    return () => { document.documentElement.style.overflow = previousOverflow }
  }, [open])

  return (
    <div
      ref={rootRef}
      id="mobile-menu"
      className="fixed inset-0 z-[45] overflow-y-auto overflow-x-hidden bg-[#050505] md:hidden"
      onClick={(e) => { if (!(e.target as Element).closest("button")) onDismiss() }}
    >
      <ul className="flex min-h-full flex-col justify-center px-6 pb-16 pt-20">
        {items.map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              className="group block w-full cursor-pointer overflow-hidden pt-10 text-left font-serif text-[clamp(40px,13vw,60px)] font-light leading-[1.2] tracking-tight text-white focus-visible:outline-2 focus-visible:outline-white/70"
              onClick={() => onSelect(id)}
            >
              <span data-word className="block pb-1"><span className="block origin-bottom-left transition-transform duration-200 group-active:scale-95">{label}</span></span>
            </button>
            {/* The white shows for the instant before the live metal starts. */}
            <div data-line aria-hidden="true" className="isolate bg-white/70"><LiquidMetalLine thickness={2} /></div>
          </li>
        ))}
      </ul>
      {items.map(({ id }) => (
        <span key={id} data-drop aria-hidden="true" className="pointer-events-none absolute left-0 top-0 rounded-full bg-white opacity-0" />
      ))}
    </div>
  )
}
