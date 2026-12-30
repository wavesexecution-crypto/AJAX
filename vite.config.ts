import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { existsSync } from 'node:fs'
import path from 'path'

/** Runs the services in api/ in the local preview, saving practice bookings to a folder here. */
function servicesPreview(): Plugin {
  return {
    name: 'services-preview',
    configureServer(server) {
      const secrets = path.resolve(__dirname, '.env.iris.local')
      if (existsSync(secrets)) process.loadEnvFile(secrets)
      process.env.BOOKINGS_FOLDER = path.resolve(__dirname, '.bookings-preview')
      for (const name of ['bookings', 'iris', 'reminders', 'studio']) {
        server.middlewares.use(`/api/${name}`, async (req, res, next) => {
          try {
            const service = await server.ssrLoadModule(`/api/${name}.js`)
            const handler = service[req.method ?? '']
            if (!handler) {
              res.statusCode = 405
              res.end()
              return
            }
            const chunks: Buffer[] = []
            for await (const chunk of req) chunks.push(chunk)
            const response: Response = await handler(new Request(`http://localhost/api/${name}`, {
              method: req.method,
              headers: { 'content-type': req.headers['content-type'] ?? '', authorization: req.headers.authorization ?? '' },
              body: req.method === 'GET' ? undefined : Buffer.concat(chunks).toString(),
            }))
            res.statusCode = response.status
            response.headers.forEach((value, header) => res.setHeader(header, value))
            res.end(await response.text())
          } catch (error) {
            next(error)
          }
        })
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // Iris only appears once its key is in place, so visitors never meet a chat that can't answer.
  // Only yes or no reaches the website, never the key.
  define: { __IRIS_READY__: JSON.stringify(command === 'serve' || Boolean(process.env.IRIS_API_KEY)) },
  plugins: [react(), servicesPreview()],
  // The company site, the products at seai.store, and the guides.
  build: { rollupOptions: { input: ["index.html", "store.html", "guides/replace-excel-with-custom-dashboard/index.html"] } },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
}))
