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
    plugins: [react()],
    build: {
      rollupOptions: {
        input: resolve('src/index.html')
      }
    }
  }
})
