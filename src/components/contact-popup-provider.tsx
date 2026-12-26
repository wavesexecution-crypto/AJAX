import { useCallback, useState, type ReactNode } from "react"
import { ContactDialog } from "@/components/contact-dialog"
import { ContactPopupContext } from "@/lib/contact-popup"

/** Holds the site's single contact popup so any button can open it. */
export function ContactPopupProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const openPopup = useCallback(() => setOpen(true), [])

  return (
    <ContactPopupContext value={openPopup}>
      {children}
      {open && <ContactDialog onClose={() => setOpen(false)} />}
    </ContactPopupContext>
  )
}
