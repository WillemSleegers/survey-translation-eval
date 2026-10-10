import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Vite only watches this directory, so a new run or program folder outside it wouldn't
// show up until a restart. Watching them lets import.meta.glob pick up new files.
const watchOutside = (dirs: string[]): Plugin => ({
  name: 'watch-outside',
  configureServer(server) {
    server.watcher.add(dirs.map((dir) => path.resolve(import.meta.dirname, dir)))
  },
})

export default defineConfig({
  plugins: [react(), tailwindcss(), watchOutside(['../corpus', '../runs'])],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  // The corpus lives outside this directory, at ../corpus/<program>/.
  server: { fs: { allow: ['..'] } },
})
