import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        if (!raw) return resolve({})
        const ct = String(req.headers['content-type'] || '')
        if (ct.includes('application/json')) {
          resolve(JSON.parse(raw))
          return
        }
        resolve({ url: raw })
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

async function handleMapsExpand(req, res, next) {
  const url = req.url || ''
  if (!url.startsWith('/api/admin/maps/expand')) return next()

  try {
    const { expandMapsInput } = await import('./server/mapsExpandCore.js')
    let raw = ''

    if (req.method === 'POST') {
      const body = await readRequestBody(req)
      raw = String(body?.url ?? body?.q ?? '').trim()
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      const parsed = new URL(url, 'http://localhost')
      raw = parsed.searchParams.get('url') || parsed.searchParams.get('q') || ''
    } else {
      res.statusCode = 405
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ ok: false, message: 'Method not allowed' }))
      return
    }

    const result = await expandMapsInput(raw)
    const status = result.ok ? 200 : (result.status || 422)
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.end(JSON.stringify(result))
  } catch (err) {
    console.error('[vite maps/expand]', err)
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ ok: false, message: err?.message || 'فشل فك اللينك' }))
  }
}

function mapsExpandPlugin() {
  return {
    name: 'maps-expand-middleware',
    configureServer(server) {
      server.middlewares.use(handleMapsExpand)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handleMapsExpand)
    },
  }
}

export default defineConfig({
  plugins: [react(), mapsExpandPlugin()],
  base: '/react/',
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (id.includes('firebase')) return 'firebase'
          if (id.includes('pusher-js')) return 'pusher'
          if (id.includes('xlsx')) return 'xlsx'
          if (id.includes('recharts') || id.includes('d3-')) return 'charts'
          if (id.includes('lucide-react')) return 'icons'
          if (
            id.includes('node_modules/react-dom')
            || id.includes('node_modules/react-router')
            || id.includes('node_modules/scheduler')
            || /node_modules[/\\]react[/\\]/.test(id)
          ) {
            return 'react-vendor'
          }
        },
      },
    },
    chunkSizeWarningLimit: 900,
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/stripe': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/api/admin/account-session': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/api/admin/create-user': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/api/admin/users': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/api': {
        target: 'https://drivo1.elmoroj.com',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
