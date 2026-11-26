// Konfiguriert den Vue-Entwicklungsserver und die Weiterleitung an die API.
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    // Leitet fetch-Anfragen mit /api an den Node-Server auf Port 3001 weiter.
    proxy: { '/api': { target: 'http://127.0.0.1:3001' } },
    // Verhindert, dass interne Serverdateien oder Zugangsdaten über Vite geladen werden.
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/server/**',
        '**/src/data/**'
      ]
    }
  },
  preview: { proxy: { '/api': { target: 'http://127.0.0.1:3001' } } }
})
