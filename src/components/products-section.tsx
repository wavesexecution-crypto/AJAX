import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"
import { flushSync } from "react-dom"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button"
import { PRODUCTS, productPath } from "@/data/products"
import { useContactPopup } from "@/lib/contact-popup"
import { calm, SPRING } from "@/lib/popup-motion"
import { cn } from "@/lib/utils"

type Kind = "whatsapp" | "voice" | "custom"

/** Made-up exchanges, labelled as examples on the page. `wait` is how long Seai "thinks" before answering. */
const DEMOS: Record<string, { kind: Kind; wait: number }> = {
  "seai-whatsapp": { kind: "whatsapp", wait: 1500 },
  "seai-voice": { kind: "voice", wait: 2300 },
  "seai-custom": { kind: "custom", wait: 1400 },
}
const WAVE = [16, 30, 52, 38, 70, 92, 60, 34, 48, 80, 100, 66, 42, 24, 56, 86, 72, 40, 62, 94, 58, 30, 46, 68, 36, 20]
const PIECES = [
  { label: "Your sheets", loose: "-translate-x-1 translate-y-3 -rotate-8" },
  { label: "Your tools", loose: "-translate-y-5 rotate-5" },
  { label: "Your people", loose: "translate-x-1 translate-y-6 rotate-10" },
]
/** Where Seai's answer waits as a small pill, and the shape it grows into. */
const ANSWER: Record<Kind, { waiting: string; done: string }> = {
  whatsapp: { waiting: "right-6 sm:right-10", done: "right-6 w-max max-w-[80%] sm:right-10 sm:max-w-[340px]" },
  voice: { waiting: "left-6 sm:left-10", done: "inset-x-6 sm:inset-x-10" },
  custom: { waiting: "left-1/2 -ml-9", done: "inset-x-6 rounded-t-[4px] sm:inset-x-10" },
}
/** Room kept below the stage, so the Ask Iris button never sits on it. */
const CLEARANCE = 96
/** Room kept above the picked name, for the site's top bar. */
const TOP_BAR = 88
const MOVE = { duration: 720, easing: SPRING }

interface Box { left: number; top: number; width: number; height: number }

function boxIn(element: Element, frame: Element): Box {
  const box = element.getBoundingClientRect()
  const origin = frame.getBoundingClientRect()
  return { left: box.left - origin.left, top: box.top - origin.top, width: box.width, height: box.height }
}

/** What the customer brings: a message, a voice, or loose parts. */
function Request({ kind, done }: { kind: Kind; done: boolean }) {
  if (kind === "whatsapp") {
    return (
      <p className="rise-in absolute left-6 top-24 max-w-[80%] origin-bottom-left rounded-[22px] bg-white/12 px-5 py-3 text-[17px] leading-snug text-white sm:left-10 sm:top-28 lg:text-[19px]">
        Has my order left yet?
      </p>
    )
  }
  if (kind === "voice") {
    return (
      <div className="rise-in absolute inset-x-6 top-20 sm:inset-x-10 sm:top-24">
        <div aria-hidden="true" className={cn("flex h-24 items-center gap-[1.6%] transition-[scale,opacity] duration-700 ease-[cubic-bezier(.22,1,.36,1)] lg:h-28", done && "opacity-40 motion-safe:scale-y-40")}>
          {WAVE.map((height, index) => (
            <span key={index} className="voice-bar flex-1 rounded-full bg-white" style={{ height: `${height}%`, animationDelay: `${index * -173}ms` }} />
          ))}
        </div>
        <p className="mt-4 text-[17px] leading-snug text-white/70 lg:text-[19px]">“Can I move my visit to Friday?”</p>
      </div>
    )
  }
  return (
    <div className="rise-in absolute inset-x-6 bottom-[132px] flex sm:inset-x-10">
      {PIECES.map((piece, index) => (
        <span
          key={piece.label}
          className={cn(
            "flex h-20 flex-1 items-center justify-center border px-1 text-center text-[15px] leading-tight text-white transition-all duration-700 ease-[cubic-bezier(.34,1.4,.5,1)] lg:text-[17px]",
            done
              ? cn("border-white", index === 0 && "rounded-tl-[22px]", index === 2 && "rounded-tr-[22px]", index > 0 && "border-l-0")
              : cn("mx-1.5 rounded-[14px] border-dashed border-white/60", piece.loose),
          )}
        >
          {piece.label}
        </span>
      ))}
    </div>
  )
}

function Answer({ kind }: { kind: Kind }) {
  if (kind === "whatsapp") return <p className="px-5 py-3 text-[17px] leading-snug lg:text-[19px]">Yes, it left this morning. It reaches you tomorrow.</p>
  if (kind === "voice") {
    return (
      <div className="flex items-baseline justify-between gap-4 px-5 py-4">
        <p className="text-[17px] leading-snug lg:text-[19px]">Visit moved</p>
        <p className="text-[17px] font-medium leading-snug lg:text-[19px]">Friday, 4 pm</p>
      </div>
    )
  }
  return <p className="flex h-20 items-center justify-center px-5 text-center text-[19px] font-medium leading-tight lg:text-[22px]">One system, built your way</p>
}

/**
 * Three names and one stage. Picking a name plays that product's example.
 * On phones the stage slides in under the picked name, so the section never
 * changes height; from `lg` up it stays beside the names.
 */
export function ProductsSection() {
  const openContact = useContactPopup()
  // `run` restarts the example when the same name is picked again.
  const [scene, setScene] = useState({ active: 0, done: false, run: 0 })
  const listRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const answerRef = useRef<HTMLDivElement>(null)
  const names = useRef<(HTMLButtonElement | null)[]>([])
  const before = useRef<{ moved: Map<Element, Box>; answer: Box } | null>(null)
  const running = useRef<Animation[]>([])
  const timer = useRef(0)

  const product = PRODUCTS[scene.active]
  const { kind } = DEMOS[product.slug]

  /** Notes where everything is on screen right now, even mid-move, so the next change starts from there. */
  const remember = useCallback(() => {
    const list = listRef.current
    const stage = stageRef.current
    const answer = answerRef.current
    if (!list || !stage || !answer) return
    const moved = new Map<Element, Box>()
    for (const element of [...names.current, stage]) if (element) moved.set(element, boxIn(element, list))
    before.current = { moved, answer: boxIn(answer, stage) }
  }, [])

  const play = useCallback((active: number) => {
    window.clearTimeout(timer.current)
    const still = calm()
    remember()
    setScene((current) => ({ active, done: still, run: current.run + 1 }))
    if (still) return
    timer.current = window.setTimeout(() => {
      remember()
      setScene((current) => ({ ...current, done: true }))
    }, DEMOS[PRODUCTS[active].slug].wait)
  }, [remember])

  // The first example waits until someone can see it.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      play(0)
    }, { threshold: 0.45 })
    observer.observe(stage)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer.current)
    }
  }, [play])

  useLayoutEffect(() => {
    const from = before.current
    const list = listRef.current
    const stage = stageRef.current
    const answer = answerRef.current
    before.current = null
    running.current.forEach((animation) => animation.cancel())
    running.current = []
    if (!from || !list || !stage || !answer || calm()) return

    for (const [element, old] of from.moved) {
      const now = boxIn(element, list)
      const x = old.left - now.left
      const y = old.top - now.top
      if (Math.abs(x) + Math.abs(y) > 1) running.current.push(element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], MOVE))
    }

    const frame = (box: Box) => ({ left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, right: "auto", bottom: "auto", margin: "0px", maxWidth: "none" })
    const now = boxIn(answer, stage)
    running.current.push(answer.animate([frame(from.answer), frame(now)], MOVE))
    // Held at its final width so the words don't rewrap while the shape grows.
    const words = answer.firstElementChild
    if (words) {
      running.current.push(
        words.animate([{ width: `${now.width}px` }, { width: `${now.width}px` }], MOVE.duration),
        words.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 140, fill: "backwards", easing: "ease-out" }),
      )
    }
  }, [scene])

  const pick = (active: number) => {
    // Picked by a person, so bring the whole stage on screen once it has its new place.
    flushSync(() => play(active))
    const name = names.current[active]
    const stage = stageRef.current
    if (!name || !stage) return
    // offsetTop ignores the slide that is still playing.
    const parent = stage.offsetParent?.getBoundingClientRect().top ?? 0
    const hidden = parent + stage.offsetTop + stage.offsetHeight + CLEARANCE - window.innerHeight
    const spare = parent + Math.min(name.offsetTop, stage.offsetTop) - TOP_BAR
    const distance = Math.min(hidden, spare)
    if (distance > 0) window.scrollBy({ top: distance, behavior: calm() ? "instant" : "smooth" })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const last = PRODUCTS.length - 1
    const next = {
      ArrowDown: scene.active === last ? 0 : scene.active + 1,
      ArrowUp: scene.active === 0 ? last : scene.active - 1,
      Home: 0,
      End: last,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    names.current[next]?.focus({ preventScroll: true })
    pick(next)
  }

  return (
    <section id="products" className="relative px-6 pt-24">
      <div className="mx-auto max-w-7xl">
        <h2 className="mb-8 text-3xl font-serif font-light text-white">Products</h2>

        <div ref={listRef} className="grid lg:mt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-3 lg:gap-x-16">
          <div role="tablist" aria-label="Products" aria-orientation="vertical" className="contents" onKeyDown={onKeyDown}>
            {PRODUCTS.map((item, index) => {
              const selected = index === scene.active
              return (
                <button
                  key={item.slug}
                  ref={(element) => { names.current[index] = element }}
                  type="button"
                  role="tab"
                  id={`product-${item.slug}`}
                  aria-label={item.name}
                  aria-selected={selected}
                  aria-controls="product-stage"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => pick(index)}
                  style={{ order: index * 2 }}
                  className={cn(
                    "relative z-10 w-fit cursor-pointer self-center rounded-lg py-3 text-left text-[clamp(48px,14vw,64px)] font-serif font-light leading-none tracking-tight transition-colors duration-500 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white/70 lg:col-start-1 lg:py-6 lg:text-[clamp(64px,7.4vw,108px)]",
                    selected ? "text-white" : "text-white/45 hover:text-white/80",
                  )}
                >
                  {item.name.replace("Seai ", "")}
                </button>
              )
            })}
          </div>

          <div
            ref={stageRef}
            id="product-stage"
            role="tabpanel"
            aria-labelledby={`product-${product.slug}`}
            style={{ order: scene.active * 2 + 1 }}
            className="relative mb-12 mt-3 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:my-0"
          >
            <LiquidMetalBorder className="h-[400px] rounded-[32px] lg:h-full lg:min-h-[460px]" thickness={2}>
              <div className="h-full rounded-[32px] bg-[#0a0a0a]/85">
                <div className="flex items-center justify-between gap-4 pl-6 pr-4 pt-3 text-[15px] sm:pl-10 sm:pr-8 sm:pt-5">
                  <p className="text-white/60">Example</p>
                  <a href={productPath(product.slug)} className="flex h-11 items-center rounded-lg px-2 text-white/80 underline decoration-white/40 underline-offset-4 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-white/70">
                    About {product.name}
                  </a>
                </div>
                <Request key={scene.run} kind={kind} done={scene.done} />
              </div>
            </LiquidMetalBorder>

            <div
              ref={answerRef}
              className={cn(
                "absolute bottom-[52px] overflow-hidden rounded-[22px] bg-white text-black transition-[border-radius] duration-700",
                scene.done ? ANSWER[kind].done : cn("h-11 w-[72px]", ANSWER[kind].waiting),
              )}
            >
              {scene.done ? <Answer key="answer" kind={kind} /> : (
                <div key="waiting" aria-hidden="true" className="flex h-11 items-center justify-center gap-1.5">
                  {[0, 1, 2].map((dot) => <span key={dot} className="size-2 rounded-full bg-black motion-safe:animate-pulse" style={{ animationDelay: `${dot * 180}ms` }} />)}
                </div>
              )}
            </div>

            <div className="absolute -bottom-[23px] left-1/2 z-20 -translate-x-1/2">
              <LiquidMetalButton label="Get Started" onClick={openContact} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
