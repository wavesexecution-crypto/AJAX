import { useCallback, useState, type ReactNode } from "react"
import { ContactDialog } from "@/components/contact-dialog"
import { BookSlotContext, ContactPopupContext } from "@/lib/contact-popup"

/** Holds the site's single booking popup so any button can open it. */
export function ContactPopupProvider({ children }: { children: ReactNode }) {
  const [popup, setPopup] = useState<{ slot: string | null } | null>(null)
  const openPopup = useCallback(() => setPopup({ slot: null }), [])
  const bookSlot = useCallback((slot: string) => setPopup({ slot }), [])

  return (
    <ContactPopupContext value={openPopup}>
      <BookSlotContext value={bookSlot}>
        {children}
        {popup && <ContactDialog initialSlot={popup.slot} onClose={() => setPopup(null)} />}
      </BookSlotContext>
    </ContactPopupContext>
  )
}
