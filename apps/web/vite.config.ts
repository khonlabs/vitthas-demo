import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig(({ command }) => ({
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  // module ในตัวของ runtime ใช้เฉพาะโค้ดฝั่ง server
  optimizeDeps: { exclude: ['bun'] },
  // ปลั๊กอินของ React ต้องอยู่หลัง TanStack Start
  plugins: [tailwindcss(), tanstackStart(), viteReact()],
  // รวม dependency ไว้ใน dist/server ตอน build เพื่อให้ image ไม่ต้องมี node_modules
  ...(command === 'build' && { environments: { ssr: { resolve: { noExternal: true } } } }),
}))
