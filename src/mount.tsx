import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { ContactPopupProvider } from '@/components/contact-popup-provider'
import { IrisChat } from '@/components/iris-chat'

/** Set in vite.config.ts. */
declare const __IRIS_READY__: boolean

/** Puts a site on the page together with the booking popup and Iris, which both sites share. */
export function mount(site: ReactNode) {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ContactPopupProvider>
        {site}
        {__IRIS_READY__ && <IrisChat />}
      </ContactPopupProvider>
    </StrictMode>,
  )
}
