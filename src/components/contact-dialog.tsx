import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react"
import { ArrowLeft, X } from "lucide-react"
import { BookingCalendar } from "@/components/booking-calendar"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { CONTACT } from "@/data/contact"
import { bookCall, BookingError, fetchOpenSlots, formatDay, formatTime } from "@/lib/bookings"
import { cn } from "@/lib/utils"

interface ContactDialogProps {
  /** A time already picked elsewhere, such as in the chat. */
  initialSlot: string | null
  onClose: () => void
}

const FIELD = "mt-2 w-full rounded-2xl border border-white/25 bg-white/5 px-4 text-[16px] text-white outline-none transition-colors focus:border-white aria-invalid:border-white"
const PRIMARY = "h-12 cursor-pointer rounded-full bg-white px-6 text-[15px] font-medium text-black transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 disabled:opacity-60"

/**
 * "Book a call" popup: pick a day and time, leave a number, done. Mount it
 * to open it, unmount it to close it, so its live border only runs while it
 * is visible. The native modal dialog handles focus trapping, Escape and
 * returning focus to the opener.
 */
export function ContactDialog({ initialSlot, onClose }: ContactDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [slots, setSlots] = useState<string[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [slot, setSlot] = useState<string | null>(initialSlot)
  const [details, setDetails] = useState({ name: "", phone: "", note: "", website: "" })
  const [error, setError] = useState<{ message: string; field?: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [booked, setBooked] = useState(false)
  const dialNumber = CONTACT.phone.replace(/[^\d+]/g, "")

  // Layout effect: close() must run before the dialog leaves the page,
  // otherwise the browser cannot return focus to the opener.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = "hidden"
    return () => {
      document.documentElement.style.overflow = previousOverflow
      dialog.close()
    }
  }, [])

  const load = useCallback(() => {
    fetchOpenSlots().then(
      (open) => { setSlots(open); setLoadFailed(false) },
      () => setLoadFailed(true),
    )
  }, [])
  useEffect(load, [load])

  // Each step replaces the last, so move the reader to its heading.
  const step = booked ? "done" : slot ? "details" : "pick"
  useEffect(() => {
    if (step !== "pick") headingRef.current?.focus()
  }, [step])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!slot || saving) return
    setSaving(true)
    setError(null)
    try {
      await bookCall({ ...details, start: slot })
      setBooked(true)
    } catch (reason) {
      if (reason instanceof BookingError) {
        setError({ message: reason.message, field: reason.field })
        if (reason.field === "start") {
          setSlot(null)
          load()
        }
      } else {
        setError({ message: "We couldn’t confirm that. Check your connection and try again." })
      }
    } finally {
      setSaving(false)
    }
  }

  const change = (field: keyof typeof details) => (event: { target: { value: string } }) =>
    setDetails((current) => ({ ...current, [field]: event.target.value }))

  const callLink = dialNumber && (
    <a href={`tel:${dialNumber}`} className="whitespace-nowrap text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">
      {CONTACT.phone}
    </a>
  )
  const problem = error && <p role="alert" className="mt-6 text-[15px] text-white">{error.message}</p>

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="contact-dialog-title"
      className={cn("m-auto w-[calc(100%-2rem)] bg-transparent p-0 text-white backdrop:bg-black/70 backdrop:backdrop-blur-sm", step === "pick" ? "max-w-2xl" : "max-w-lg")}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <LiquidMetalBorder className="rounded-[32px]" thickness={2}>
        <div className="relative max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[32px] [scrollbar-color:rgb(255_255_255/0.3)_transparent] [scrollbar-width:thin] bg-[#0a0a0a] p-6 sm:p-10">
          <button
            type="button"
            aria-label="Close"
            className="absolute right-4 top-4 grid size-11 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white/60"
            onClick={onClose}
          >
            <X className="size-5" />
          </button>

          <h2 ref={headingRef} tabIndex={-1} id="contact-dialog-title" className="pr-12 text-[32px] font-serif font-light leading-tight tracking-tight outline-none sm:text-[36px]">
            {step === "done" ? "Your call is booked" : "Book a call"}
          </h2>

          {step === "pick" && (
            <>
              <p className="mt-2 text-[16px] text-white/70">Pick a time and {CONTACT.name} will call you. Times are in your time zone.</p>
              {problem}
              <div className="mt-6 sm:mt-8">
                {loadFailed ? (
                  <div>
                    <p role="alert" className="text-[16px] text-white/80">The calendar didn’t load.</p>
                    <button type="button" className={cn(PRIMARY, "mt-4")} onClick={() => { setLoadFailed(false); load() }}>Try again</button>
                  </div>
                ) : !slots ? (
                  <p role="status" className="grid min-h-[320px] place-items-center text-white/60">Loading open times…</p>
                ) : slots.length === 0 ? (
                  <p className="text-[16px] text-white/80">Every time in the next few weeks is taken. Call us instead.</p>
                ) : (
                  <BookingCalendar slots={slots} onPick={(next) => { setError(null); setSlot(next) }} />
                )}
              </div>
              {callLink && <p className="mt-8 text-[15px] text-white/70">Need to talk now? Call {callLink}</p>}
            </>
          )}

          {step === "details" && slot && (
            <form onSubmit={submit}>
              <p className="mt-2 text-[16px] text-white/70">{formatDay(new Date(slot))} at {formatTime(slot)}</p>
              <button type="button" className="mt-2 flex h-11 items-center gap-2 text-[15px] text-white/70 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-white/60" onClick={() => { setError(null); setSlot(null) }}>
                <ArrowLeft className="size-4" />
                Change time
              </button>
              <label className="mt-4 block text-[15px]">
                Your name
                <input className={cn(FIELD, "h-12")} value={details.name} onChange={change("name")} autoComplete="name" maxLength={80} required aria-invalid={error?.field === "name"} />
              </label>
              <label className="mt-5 block text-[15px]">
                Phone number, with country code
                <input className={cn(FIELD, "h-12")} type="tel" value={details.phone} onChange={change("phone")} autoComplete="tel" maxLength={30} required aria-invalid={error?.field === "phone"} />
              </label>
              <label className="mt-5 block text-[15px]">
                What should we look at? (optional)
                <textarea className={cn(FIELD, "min-h-24 resize-y py-3")} value={details.note} onChange={change("note")} maxLength={500} />
              </label>
              {/* Bots fill in every field; people never see this one. */}
              <input className="hidden" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={details.website} onChange={change("website")} />
              {problem}
              <button type="submit" className={cn(PRIMARY, "mt-8")} disabled={saving}>{saving ? "Booking…" : "Book this call"}</button>
            </form>
          )}

          {step === "done" && slot && (
            <>
              <p className="mt-6 text-[20px] text-white">{formatDay(new Date(slot))} at {formatTime(slot)}</p>
              <p className="mt-2 text-[16px] leading-relaxed text-white/70">
                {CONTACT.name} will call {details.phone.trim()}.{callLink && <> To change it, call {callLink}.</>}
              </p>
              <button type="button" className={cn(PRIMARY, "mt-8")} onClick={onClose}>Done</button>
            </>
          )}
        </div>
      </LiquidMetalBorder>
    </dialog>
  )
}
