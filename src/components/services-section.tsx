import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { ENQUIRIES, SERVICES } from "@/data/services"
import { useContactPopup } from "@/lib/contact-popup"
import { cn } from "@/lib/utils"

const STEP_MS = 850
const LAST_STEP = SERVICES.length - 1
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"

/**
 * Services, told as one example enquiry passing through each of them.
 * `step` is the last service that has handled it (-1 = not sent yet).
 */
export function ServicesSection() {
  const openContact = useContactPopup()
  const [enquiryIndex, setEnquiryIndex] = useState(0)
  const [step, setStep] = useState(-1)
  const [running, setRunning] = useState(false)
  const [ring, setRing] = useState({ top: 0, height: 0 })
  const listRef = useRef<HTMLOListElement>(null)
  const enquiry = ENQUIRIES[enquiryIndex]
  const finished = step === LAST_STEP

  useEffect(() => {
    if (!running) return
    const timer = setTimeout(() => {
      setStep(step + 1)
      if (step + 1 >= LAST_STEP) setRunning(false)
    }, STEP_MS)
    return () => clearTimeout(timer)
  }, [running, step])

  // Keep the live border on the current row, including after a resize.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => {
      const row = list.children[Math.max(step, 0)] as HTMLElement
      setRing({ top: row.offsetTop, height: row.offsetHeight })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [step])

  const send = () => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    // Bring the list into view if part of it is below the screen.
    const list = listRef.current
    if (list && list.getBoundingClientRect().bottom > window.innerHeight) {
      list.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" })
    }
    if (reduceMotion) {
      setStep(LAST_STEP)
      return
    }
    setStep(0)
    setRunning(true)
  }

  const chooseEnquiry = (index: number) => {
    setEnquiryIndex(index)
    setRunning(false)
    setStep(-1)
  }

  const jumpTo = (index: number) => {
    setRunning(false)
    setStep(index)
  }

  return (
    <section id="services" className="relative px-6 pt-24">
      <div className="mx-auto max-w-7xl">
        <h2 className="mb-8 text-3xl font-serif font-light text-white">Services</h2>
        <p className="max-w-3xl text-balance text-[clamp(30px,4.6vw,56px)] font-serif font-light leading-[1.12] tracking-tight text-white">
          One enquiry comes in. Here is everything we can do with it.
        </p>

        <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,9fr)] lg:gap-16">
          {/* The enquiry */}
          <div className="lg:sticky lg:top-28 lg:self-start">
            <div role="group" aria-label="Example business" className="flex flex-wrap gap-2">
              {ENQUIRIES.map((option, index) => (
                <button
                  key={option.business}
                  type="button"
                  aria-pressed={index === enquiryIndex}
                  onClick={() => chooseEnquiry(index)}
                  className={cn(
                    "min-h-11 cursor-pointer rounded-full px-4 text-[14px] transition-colors",
                    focusRing,
                    index === enquiryIndex ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/10 hover:text-white",
                  )}
                >
                  {option.business}
                </button>
              ))}
            </div>

            <div className="mt-6 max-w-md rounded-[24px] rounded-bl-[6px] bg-white p-6 text-black">
              <p className="text-[20px] leading-snug">{enquiry.message}</p>
              <p className="mt-3 text-[14px] text-black/60">{enquiry.from}, example customer</p>
            </div>

            <button
              type="button"
              disabled={running}
              onClick={send}
              className={cn(
                "mt-6 h-12 cursor-pointer rounded-full border border-white/30 px-6 text-[15px] font-medium text-white transition-colors hover:bg-white hover:text-black disabled:cursor-default disabled:border-white/15 disabled:bg-transparent disabled:text-white/60",
                focusRing,
              )}
            >
              {running ? "Working on it" : finished ? "Send it again" : "Send this enquiry"}
            </button>
            <p className="sr-only" aria-live="polite">
              {finished ? `All ${SERVICES.length} services have handled the enquiry.` : ""}
            </p>
          </div>

          {/* What each service does with it */}
          <div className="relative -mx-4 sm:mx-0">
            <LiquidMetalBorder
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute inset-x-0 top-0 rounded-[20px] transition-[transform,height,opacity] duration-500 ease-out motion-reduce:transition-none",
                step < 0 && "opacity-0",
              )}
              thickness={2}
              style={{ height: ring.height, transform: `translateY(${ring.top}px)` }}
            />
            <ol ref={listRef} className="relative scroll-mt-20">
              {SERVICES.map((service, index) => {
                const done = index <= step
                return (
                  <li key={service.id}>
                    <button
                      type="button"
                      aria-current={index === step ? "step" : undefined}
                      onClick={() => jumpTo(index)}
                      className={cn(
                        "grid w-full cursor-pointer gap-x-8 gap-y-1 rounded-[20px] px-4 py-4 text-left transition-colors hover:bg-white/5 sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] sm:items-center sm:px-6 sm:py-5",
                        focusRing,
                      )}
                    >
                      <span className={cn("text-[22px] font-serif font-light leading-tight transition-colors duration-500 lg:text-[26px]", done ? "text-white" : "text-white/70")}>
                        {service.name}
                      </span>
                      {/* Both texts share one cell so the row never changes height. */}
                      <span className="grid text-[15px] leading-snug">
                        <span className={cn("col-start-1 row-start-1 text-white/60 transition-opacity duration-500", done && "invisible opacity-0")}>
                          {service.description}
                        </span>
                        <span className={cn("col-start-1 row-start-1 text-white transition-opacity duration-500", !done && "invisible opacity-0")}>
                          {enquiry.results[service.id]}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        </div>

        <div className="mt-16 flex flex-wrap items-center gap-x-8 gap-y-5">
          <p className="text-[20px] font-serif font-light text-white">Take one of these, or all eight.</p>
          <button
            type="button"
            onClick={openContact}
            className={cn("h-12 cursor-pointer rounded-full bg-white px-6 text-[15px] font-medium text-black transition-colors hover:bg-white/85", focusRing)}
          >
            Talk to us
          </button>
        </div>
      </div>
    </section>
  )
}
