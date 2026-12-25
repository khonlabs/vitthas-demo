import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  // Built-in runtime modules are only used by server code
  optimizeDeps: { exclude: ['bun'] },
  // The React plugin must come after TanStack Start
  plugins: [tailwindcss(), tanstackStart(), viteReact()],
  // Bundle dependencies into dist/server when building, so the image needs no node_modules
  ...(command === 'build' && { environments: { ssr: { resolve: { noExternal: true } } } }),
}))
