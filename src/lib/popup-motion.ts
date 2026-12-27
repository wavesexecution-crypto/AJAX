import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react"

const OPEN_MS = 620
const CLOSE_MS = 380
const RESIZE_MS = 520
const CLOSE_EASE = "cubic-bezier(.32,.72,0,1)"

/** A damped spring sampled into a CSS `linear()` curve: quick to start, with one barely visible overshoot. */
function springCurve() {
  const damping = 0.84
  const speed = 9.5
  const swing = speed * Math.sqrt(1 - damping * damping)
  const points = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40
    const value = 1 - Math.exp(-damping * speed * t) * (Math.cos(swing * t) + ((damping * speed) / swing) * Math.sin(swing * t))
    return (i === 40 ? 1 : value).toFixed(4)
  })
  const curve = `linear(${points.join(",")})`
  return CSS.supports("transition-timing-function", curve) ? curve : "cubic-bezier(.22,1,.36,1)"
}
export const SPRING = springCurve()

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

// Remembers what was pressed last, so a popup can grow out of it. Safari
// doesn't focus buttons on click, so focus alone can't tell us.
let lastPressed: Element | null = null
window.addEventListener("click", (e) => { lastPressed = (e.target as Element).closest?.("button, a") ?? null }, true)

/**
 * The popup's frame when it is folded into the button that opened it: same
 * place, width, height and corners. Clipping instead of stretching keeps
 * everything inside in proportion.
 */
function foldedFrame(dialog: HTMLElement, opener: Element | null): Keyframe {
  const width = dialog.offsetWidth
  const height = dialog.offsetHeight
  const button = opener?.isConnected ? opener.getBoundingClientRect() : null
  const visible = button && button.width > 0 && button.bottom > 0 && button.top < innerHeight && button.right > 0 && button.left < innerWidth
  if (!visible) {
    return { transform: `translate(${width * 0.04}px, ${height * 0.04 + 16}px) scale(.92)`, clipPath: "inset(0px 0px 0px 0px round 32px)" }
  }
  const scale = Math.min(1, button.width / width)
  const shown = Math.min(height, button.height / scale)
  return {
    // A centred modal dialog sits at its own offset inside the screen.
    transform: `translate(${button.left - dialog.offsetLeft}px, ${button.top - dialog.offsetTop}px) scale(${scale})`,
    clipPath: `inset(0px 0px ${height - shown}px 0px round ${button.height / 2 / scale}px)`,
  }
}

/** Fades the dimmed page behind. Older browsers without support simply skip the fade. */
function fadeBackdrop(dialog: HTMLElement, frames: Keyframe[], duration: number) {
  try {
    return dialog.animate(frames, { duration, easing: "ease-out", fill: "both", pseudoElement: "::backdrop" })
  } catch {
    return null
  }
}

/** The popup fully open. `corner` matches its own rounding, so nothing jumps when the motion ends. */
const openFrame = (corner: number) => ({ transform: "translate(0px, 0px) scale(1)", clipPath: `inset(0px 0px 0px 0px round ${corner}px)` })

/**
 * Opens `dialogRef` as a modal that springs out of the button that was
 * pressed, and returns a `close` that folds it back in before `onClosed`.
 * Closing part-way through opening carries on from wherever it is.
 */
export function usePopupMotion(dialogRef: RefObject<HTMLDialogElement | null>, panelRef: RefObject<HTMLElement | null>, onClosed: () => void, corner = 32) {
  const opener = useRef<Element | null>(null)
  const running = useRef<Animation[]>([])
  const closing = useRef(false)

  // Layout effect: close() must run before the dialog leaves the page,
  // otherwise the browser cannot return focus to the opener.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const panel = panelRef.current
    if (!dialog || !panel) return
    opener.current ??= lastPressed
    closing.current = false
    if (!dialog.open) dialog.showModal()
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"

    const simple = calm()
    const opening = simple
      ? [dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 })]
      : [
          dialog.animate([{ ...foldedFrame(dialog, opener.current), transformOrigin: "0 0" }, { ...openFrame(corner), transformOrigin: "0 0" }], { duration: OPEN_MS, easing: SPRING }),
          // The shell appears at once and its contents follow, so text never shows squeezed.
          dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, easing: "ease-out" }),
          ...Array.from(panel.children, (child) => child.animate([{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1 }], { duration: 380, easing: "ease-out" })),
        ]
    const backdrop = fadeBackdrop(dialog, [{ opacity: 0 }, { opacity: 1 }], simple ? 160 : 360)
    running.current = backdrop ? [...opening, backdrop] : opening

    return () => {
      running.current.forEach((animation) => animation.cancel())
      running.current = []
      document.documentElement.style.overflow = previousOverflow
      dialog.close()
    }
  }, [dialogRef, panelRef, corner])

  return useCallback(() => {
    const dialog = dialogRef.current
    const panel = panelRef.current
    if (!dialog || !panel || closing.current) return
    closing.current = true
    dialog.style.pointerEvents = "none"

    const now = getComputedStyle(dialog)
    const from: Keyframe = {
      transform: now.transform === "none" ? openFrame(corner).transform : now.transform,
      clipPath: now.clipPath === "none" ? openFrame(corner).clipPath : now.clipPath,
      transformOrigin: "0 0",
    }
    const opacity = now.opacity
    const dim = getComputedStyle(dialog, "::backdrop").opacity
    const contents = Array.from(panel.children, (child) => [child, getComputedStyle(child).opacity] as const)
    running.current.forEach((animation) => animation.cancel())

    let fold: Animation
    if (calm()) {
      fold = dialog.animate([{ opacity }, { opacity: 0 }], { duration: 140, fill: "forwards" })
      running.current = [fold]
    } else {
      const folded = foldedFrame(dialog, opener.current)
      fold = dialog.animate([from, { ...folded, transformOrigin: "0 0" }], { duration: CLOSE_MS, easing: CLOSE_EASE, fill: "forwards" })
      running.current = [
        fold,
        // Stays solid most of the way home, then melts into the button.
        dialog.animate([{ opacity }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], { duration: CLOSE_MS, fill: "forwards" }),
        ...contents.map(([child, shown]) => child.animate([{ opacity: shown }, { opacity: 0 }], { duration: 150, easing: "ease-out", fill: "forwards" })),
      ]
    }
    const backdrop = fadeBackdrop(dialog, [{ opacity: dim || 1 }, { opacity: 0 }], CLOSE_MS)
    if (backdrop) running.current.push(backdrop)
    fold.onfinish = onClosed
  }, [dialogRef, panelRef, onClosed, corner])
}

/** Glides the popup to its new size whenever `step` changes, instead of jumping, and eases in what's new. */
export function useSmoothSteps(dialogRef: RefObject<HTMLDialogElement | null>, panelRef: RefObject<HTMLElement | null>, step: string) {
  const size = useRef<{ width: number; height: number } | null>(null)
  const shownStep = useRef(step)
  const running = useRef<Animation[]>([])

  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const observer = new ResizeObserver(() => { size.current = { width: panel.offsetWidth, height: panel.offsetHeight } })
    observer.observe(panel)
    return () => observer.disconnect()
  }, [panelRef])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const panel = panelRef.current
    if (!dialog || !panel || shownStep.current === step) return
    shownStep.current = step
    const before = size.current
    running.current.forEach((animation) => animation.cancel())
    if (!before || calm()) return
    const width = panel.offsetWidth
    const height = panel.offsetHeight
    const timing = { duration: RESIZE_MS, easing: SPRING }
    running.current = [
      dialog.animate([{ width: `${before.width}px`, maxWidth: "none" }, { width: `${width}px`, maxWidth: "none" }], timing),
      panel.animate([{ height: `${before.height}px`, overflow: "hidden" }, { height: `${height}px`, overflow: "hidden" }], timing),
      // Everything but the close button, which never changes.
      ...Array.from(panel.children).slice(1).map((child) =>
        child.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 60, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" })),
    ]
  }, [dialogRef, panelRef, step])
}
