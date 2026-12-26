import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { ContactPopupProvider } from '@/components/contact-popup-provider'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ContactPopupProvider>
      <App />
    </ContactPopupProvider>
  </StrictMode>,
)
