import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { ContactPopupProvider } from '@/components/contact-popup-provider'
import { IrisChat } from '@/components/iris-chat'
import App from './App.tsx'

/** Set in vite.config.ts. */
declare const __IRIS_READY__: boolean

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ContactPopupProvider>
      <App />
      {__IRIS_READY__ && <IrisChat />}
    </ContactPopupProvider>
  </StrictMode>,
)
