import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import path from 'path'

/**
 * Link previews (WhatsApp, LinkedIn) need a full image address. Vercel
 * provides the live domain during its builds; set SITE_URL to override
 * it or when building anywhere else.
 */
function sharingImageUrl(): Plugin {
  const host = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL
  const origin = host && (/^https?:/.test(host) ? host : `https://${host}`).replace(/\/+$/, '')
  return {
    name: 'sharing-image-url',
    transformIndexHtml: (html) =>
      origin ? html.replace('content="/og-image.jpg"', `content="${origin}/og-image.jpg"`) : html,
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), sharingImageUrl()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
