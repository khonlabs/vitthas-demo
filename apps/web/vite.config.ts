import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  // Built-in runtime modules are only used by server code
  optimizeDeps: { exclude: ['bun'] },
  plugins: [
    tailwindcss(),
    tanstackStart(),
    // Must come after TanStack Start. React Compiler memoizes components, and the build names the ones it skips.
    viteReact({ compiler: { logDiagnostics: true } }),
  ],
  // Bundle dependencies into dist/server when building, so the image needs no node_modules
  ...(command === 'build' && { environments: { ssr: { resolve: { noExternal: true } } } }),
}))
