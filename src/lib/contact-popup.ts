import { createContext, useContext } from "react"

/** Opens the contact popup. Provided by `ContactPopupProvider`. */
export const ContactPopupContext = createContext<() => void>(() => {})

export function useContactPopup() {
  return useContext(ContactPopupContext)
}
