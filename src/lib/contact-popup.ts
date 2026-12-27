import { createContext, useContext } from "react"

/** Opens the booking popup. Provided by `ContactPopupProvider`. */
export const ContactPopupContext = createContext<() => void>(() => {})

export function useContactPopup() {
  return useContext(ContactPopupContext)
}

/** Opens the booking popup with a time already picked, a note already written, or both. */
export const BookSlotContext = createContext<(slot: string | null, note?: string) => void>(() => {})

export function useBookSlot() {
  return useContext(BookSlotContext)
}
