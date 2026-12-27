import { useCallback, useState, type ReactNode } from "react"
import { ContactDialog } from "@/components/contact-dialog"
import { BookSlotContext, ContactPopupContext } from "@/lib/contact-popup"

/** Holds the site's single booking popup so any button can open it. */
export function ContactPopupProvider({ children }: { children: ReactNode }) {
  const [popup, setPopup] = useState<{ slot: string | null; note: string } | null>(null)
  const openPopup = useCallback(() => setPopup({ slot: null, note: "" }), [])
  const bookSlot = useCallback((slot: string | null, note = "") => setPopup({ slot, note }), [])

  return (
    <ContactPopupContext value={openPopup}>
      <BookSlotContext value={bookSlot}>
        {children}
        {popup && <ContactDialog initialSlot={popup.slot} initialNote={popup.note} onClose={() => setPopup(null)} />}
      </BookSlotContext>
    </ContactPopupContext>
  )
}
