import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Check, Copy, Phone, X } from "lucide-react"
import { LiquidMetalBorder } from "@/components/ui/liquid-metal-border"
import { CONTACT } from "@/data/contact"

interface ContactDialogProps {
  onClose: () => void
}

/**
 * "Call us" popup. Mount it to open it, unmount it to close it, so its
 * live borders only run while it is visible. The native modal dialog
 * handles focus trapping, Escape and returning focus to the opener.
 */
export function ContactDialog({ onClose }: ContactDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState(false)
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

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT.phone)
      setCopied(true)
    } catch {
      // Clipboard blocked: the number stays visible and selectable.
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="contact-dialog-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md bg-transparent p-0 text-white backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <LiquidMetalBorder className="rounded-[32px]" thickness={2}>
        <div className="relative rounded-[32px] bg-[#0a0a0a] p-8 sm:p-10">
          <button
            type="button"
            aria-label="Close"
            className="absolute right-4 top-4 grid size-11 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white/60"
            onClick={onClose}
          >
            <X className="size-5" />
          </button>

          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-white motion-safe:animate-pulse" />
            <span className="text-[11px] font-mono uppercase tracking-widest text-white/60">
              Call us right now
            </span>
          </div>

          <h2 id="contact-dialog-title" className="mt-8 text-[36px] font-serif font-light leading-tight tracking-tight">
            {CONTACT.name || "Seai."}
          </h2>

          {dialNumber ? (
            <>
              <p className="mt-2 select-all text-[22px] font-light text-white/80">{CONTACT.phone}</p>
              <div className="mt-10 flex flex-wrap items-center gap-3">
                <LiquidMetalBorder className="rounded-full" thickness={2}>
                  <a
                    href={`tel:${dialNumber}`}
                    className="flex h-12 items-center gap-2 rounded-full px-6 text-sm font-medium transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white/60"
                  >
                    <Phone className="size-4" />
                    Call now
                  </a>
                </LiquidMetalBorder>
                <button
                  type="button"
                  className="flex h-12 items-center gap-2 rounded-full px-5 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white/60"
                  onClick={copyNumber}
                >
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  <span aria-live="polite">{copied ? "Copied" : "Copy number"}</span>
                </button>
              </div>
            </>
          ) : (
            <p className="mt-2 text-white/60">Phone number coming soon.</p>
          )}
        </div>
      </LiquidMetalBorder>
    </dialog>
  )
}
