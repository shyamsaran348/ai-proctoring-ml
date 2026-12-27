import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Django backend the dev server proxies /api and /media to. Override when port 8000 is
// taken, e.g. BACKEND_URL=http://127.0.0.1:8002 npm run dev
const backend = process.env.BACKEND_URL || 'http://localhost:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react()
  ],
  server: {
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true,
        secure: false,
      },
      '/media': {
        target: backend,
        changeOrigin: true,
        secure: false,
      }
    }
  }
})
