import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import { ArrowLeft, ArrowUp, Plus, X } from "lucide-react"
import { IrisOrb, type Mood } from "@/components/iris-orb"
import { useBookSlot } from "@/lib/contact-popup"
import { calm, usePopupMotion } from "@/lib/popup-motion"
import type { Studio } from "@/lib/studio"
import { cn } from "@/lib/utils"

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
const PRIMARY = cn("h-12 cursor-pointer rounded-full bg-white px-6 text-[16px] font-medium text-black transition-colors hover:bg-white/85 disabled:bg-white/20 disabled:text-white/50", FOCUS)
const QUIET = cn("flex h-11 cursor-pointer items-center gap-2 rounded-full text-[15px] text-white/70 transition-colors hover:text-white", FOCUS)
const TITLE = "text-balance font-serif font-light tracking-tight text-white outline-none"

/**
 * Iris's product studio, full screen: say what the business is, answer three
 * questions, meet three products designed for it, book the call.
 */
export function StudioDialog({ studio, onClose }: { studio: Studio; onClose: () => void }) {
  const { asked, answers, made, working, error } = studio
  const book = useBookSlot()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const stepRef = useRef<HTMLDivElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const businessRef = useRef<HTMLTextAreaElement>(null)
  const close = usePopupMotion(dialogRef, panelRef, onClose, 0)
  const [own, setOwn] = useState("")
  const [ripple, setRipple] = useState(0)
  const leaving = useRef(false)

  const question = asked?.questions[answers.length]
  const step = made ? "done" : question ? `question ${answers.length + 1}` : asked ? "making" : working ? "thinking" : "business"
  const mood: Mood = made ? "done" : !working ? "resting" : asked ? "making" : "thinking"

  // Ready to type at once, except on touch screens, where the keyboard would cover Iris.
  useEffect(() => { if (window.matchMedia("(pointer: fine)").matches) businessRef.current?.focus({ preventScroll: true }) }, [])

  // Each step replaces the last, so start at its top and move the reader to its heading.
  const shown = useRef("")
  useEffect(() => {
    if (shown.current && shown.current !== step) {
      panelRef.current?.scrollTo(0, 0)
      if (step !== "business") headingRef.current?.focus({ preventScroll: true })
    }
    shown.current = step
  }, [step])

  /** Lets the current words leave before the next ones arrive. */
  const then = (next: () => void) => {
    if (leaving.current) return
    leaving.current = true
    const go = () => { leaving.current = false; next() }
    const words = stepRef.current
    if (!words) return go()
    const away = words.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: calm() ? "none" : "translateY(-18px)" }], { duration: calm() ? 120 : 220, easing: "ease-in", fill: "forwards" })
    away.onfinish = go
  }

  const begin = (event?: FormEvent) => {
    event?.preventDefault()
    if (studio.business.trim()) then(() => void studio.begin())
  }
  const give = (text: string) => {
    if (!text) return
    setRipple((count) => count + 1)
    then(() => { studio.answer(text); setOwn("") })
  }
  const onBusinessKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    begin()
  }

  const problem = error && <p role="alert" className="mt-6 max-w-[42ch] text-[16px] text-white">{error}</p>

  return (
    <dialog
      ref={dialogRef}
      aria-label="Design your products with Iris"
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-black p-0 text-white backdrop:bg-black/70"
      onCancel={(event) => { event.preventDefault(); close() }}
    >
      <div ref={panelRef} className="relative h-full overflow-y-auto overscroll-contain [scrollbar-color:rgb(255_255_255/0.3)_transparent] [scrollbar-width:thin]">
        {/* Beside the words the orb stays put; above them it scrolls away with the page. */}
        <div className="pointer-events-none relative z-0 h-0 beside:sticky beside:top-0"><div className="relative h-dvh"><IrisOrb mood={mood} ripple={ripple} /></div></div>

        <header className="sticky top-0 z-20 flex h-16 items-center justify-between bg-linear-to-b from-black from-75% to-transparent pl-6 pr-3 beside:pl-12 beside:pr-9">
          <p className="font-serif text-[28px] font-light tracking-tight">Iris</p>
          <button type="button" aria-label="Close" onClick={close} className={cn("grid size-11 cursor-pointer place-items-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white", FOCUS)}>
            <X className="size-6" />
          </button>
        </header>

        <div className={cn("relative z-10 flex min-h-[calc(100%-4rem)] flex-col px-6 pb-8 beside:w-[54%] beside:justify-center beside:pb-12 beside:pl-12 beside:pr-0 beside:pt-4", step === "thinking" || step === "making" ? "pt-[27svh]" : "justify-end pt-[22svh]")}>
          <div ref={stepRef} key={step} className="studio-step">
            {step === "business" && (
              <form onSubmit={begin}>
                <h2 ref={headingRef} tabIndex={-1} className={cn(TITLE, "text-[clamp(36px,5vw,76px)] leading-[1.06]")}>What’s your business?</h2>
                <p className="mt-4 max-w-[46ch] text-[17px] leading-relaxed text-white/75 beside:text-[19px]">
                  Write anything about it, or paste your website. No website? Your business name and location is enough.
                </p>
                <textarea
                  ref={businessRef}
                  aria-label="About your business"
                  value={studio.business}
                  onChange={(event) => studio.setBusiness(event.target.value)}
                  onKeyDown={onBusinessKey}
                  maxLength={1200}
                  rows={2}
                  className="mt-8 block field-sizing-content max-h-[30svh] min-h-20 w-full max-w-2xl resize-none border-b border-white/35 bg-transparent pb-3 font-serif text-[clamp(20px,2vw,28px)] font-light leading-snug outline-none transition-colors focus:border-white"
                />
                {problem}
                <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
                  <button type="submit" disabled={!studio.business.trim()} className={PRIMARY}>Continue</button>
                  <p className="max-w-[44ch] text-[13px] leading-snug text-white/60">Three questions, then your products. An outside AI service reads this, so leave out private details.</p>
                </div>
              </form>
            )}

            {step === "thinking" && <h2 ref={headingRef} tabIndex={-1} role="status" className={cn(TITLE, "text-[clamp(30px,3.6vw,54px)] leading-tight")}>Picturing your day…</h2>}

            {question && !made && (
              <>
                {answers.length === 0 && (
                  <p className="mb-6 max-w-[46ch] text-[17px] leading-relaxed text-white/75 beside:text-[19px]">
                    {asked?.siteMissed && "I couldn’t open that website, so I’ll go by what you wrote. "}{asked?.opener}
                  </p>
                )}
                <p className="text-[15px] tabular-nums text-white/60">{answers.length + 1} of {asked?.questions.length}</p>
                <h2 ref={headingRef} tabIndex={-1} className={cn(TITLE, "mt-2 max-w-[24ch] text-[clamp(27px,3.5vw,54px)] leading-[1.14]")}>{question.ask}</h2>
                <ul className="mt-7 grid max-w-xl gap-2.5">
                  {question.answers.map((answer) => (
                    <li key={answer}>
                      <button type="button" onClick={() => give(answer)} className={cn("min-h-[52px] w-full cursor-pointer rounded-[26px] border border-white/30 bg-black/50 px-6 py-3 text-left text-[17px] leading-snug transition-colors duration-200 hover:border-white hover:bg-white hover:text-black active:bg-white active:text-black", FOCUS)}>
                        {answer}
                      </button>
                    </li>
                  ))}
                  <li>
                    <form onSubmit={(event) => { event.preventDefault(); give(own.trim()) }} className="flex items-center rounded-[26px] border border-white/30 bg-black/50 p-1 transition-colors focus-within:border-white">
                      <input aria-label="Your own answer" placeholder="Or say it your way" value={own} onChange={(event) => setOwn(event.target.value)} maxLength={300} className="h-[42px] min-w-0 flex-1 bg-transparent pl-5 text-[17px] outline-none placeholder:text-white/60" />
                      <button type="submit" aria-label="Send" disabled={!own.trim()} className={cn("grid size-[42px] shrink-0 cursor-pointer place-items-center rounded-full bg-white text-black disabled:invisible", FOCUS)}><ArrowUp className="size-5" /></button>
                    </form>
                  </li>
                </ul>
                <button type="button" onClick={() => then(studio.back)} className={cn(QUIET, "mt-3")}><ArrowLeft className="size-4" />Back</button>
              </>
            )}

            {step === "making" && (
              <>
                <h2 ref={headingRef} tabIndex={-1} role="status" className={cn(TITLE, "text-[clamp(30px,3.6vw,54px)] leading-tight")}>{working ? "Designing your products…" : "Almost there."}</h2>
                {problem}
                {!working && (
                  <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
                    <button type="button" onClick={studio.retry} className={PRIMARY}>Try again</button>
                    <button type="button" onClick={() => book(null, studio.note())} className={QUIET}>Book a call instead</button>
                  </div>
                )}
              </>
            )}

            {made && (
              <>
                <h2 ref={headingRef} tabIndex={-1} className="max-w-[40ch] text-balance text-[clamp(18px,1.7vw,24px)] leading-snug text-white/80 outline-none">{made.headline}</h2>
                <div className="mt-5">
                  {made.products.map((product, index) => (
                    <details key={product.name} name="studio-products" open={index === 0} className="studio-product group border-b border-white/20" style={{ animationDelay: `${250 + index * 220}ms` }}>
                      <summary className={cn("flex cursor-pointer list-none items-center justify-between gap-6 rounded-lg py-4 [&::-webkit-details-marker]:hidden", FOCUS)}>
                        <span className="min-w-0">
                          <span className="block font-serif text-[clamp(44px,6vw,92px)] font-light leading-none tracking-tight [overflow-wrap:anywhere]">{product.name}</span>
                          <span className="mt-2 block text-[17px] leading-snug text-white/85">{product.line}</span>
                        </span>
                        <Plus aria-hidden="true" className="size-6 shrink-0 text-white/60 transition-transform duration-300 group-open:rotate-45 motion-reduce:transition-none" strokeWidth={1.5} />
                      </summary>
                      <p className="max-w-[52ch] pb-6 text-[16px] leading-relaxed text-white/70">{product.detail}</p>
                    </details>
                  ))}
                </div>
                <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center gap-x-6 bg-linear-to-t from-black from-65% to-transparent px-6 pb-3 pt-10 beside:mx-0 beside:px-0">
                  <button type="button" onClick={() => book(null, studio.note())} className={PRIMARY}>Book a call to build them</button>
                  <button type="button" onClick={() => then(studio.restart)} className={QUIET}>Start again</button>
                </div>
                <p className="max-w-[52ch] text-[13px] leading-snug text-white/60">Iris designed these from your answers. They get built after a call, an audit of your system and a quotation.</p>
              </>
            )}
          </div>
        </div>
      </div>
    </dialog>
  )
}
