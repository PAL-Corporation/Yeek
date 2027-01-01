import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { input: resolve('electron/main.ts') } }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { input: resolve('electron/preload.ts') } }
  },
  renderer: {
    // Keep the renderer entry explicit: electron-vite otherwise falls back to
    // src/renderer/index.html, while this project keeps its renderer in src/.
    root: resolve('src'),
    resolve: { alias: { '@': resolve('src') } },
    plugins: [react(), {
      name: 'yeek-production-csp',
      transformIndexHtml(html, context) {
        if(context.server)return html
        const policy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://cdn.modrinth.com https://cdn-raw.modrinth.com; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'"
        return html.replace('<head>', '<head><meta http-equiv="Content-Security-Policy" content="'+policy+'">')
      }
    }],
    build: {
      rollupOptions: {
        input: resolve('src/index.html')
      }
    }
  }
})
