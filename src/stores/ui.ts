import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Range, Scope } from '~/schemas'

type UiState = {
  theme: 'light' | 'dark'
  range: Range
  service: Scope['service']
  /** framework = เห็นทุกชั้นจาก adapter, plain = เห็นเฉพาะ span HTTP และ DB */
  traceView: 'framework' | 'plain'
  setTheme: (theme: UiState['theme']) => void
  setRange: (range: Range) => void
  setService: (service: Scope['service']) => void
  setTraceView: (v: UiState['traceView']) => void
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: 'light',
      range: '6h',
      service: 'all',
      traceView: 'framework',
      setTheme: (theme) => set({ theme }),
      setRange: (range) => set({ range }),
      setService: (service) => set({ service }),
      setTraceView: (traceView) => set({ traceView }),
    }),
    // เรียก rehydrate() เองหลัง mount เพื่อให้ HTML จาก server ตรงกับรอบแรกใน browser
    { name: 'vitthas-ui', skipHydration: true, partialize: ({ theme, traceView }) => ({ theme, traceView }) },
  ),
)

export const useScope = (): Scope => {
  const range = useUi((s) => s.range)
  const service = useUi((s) => s.service)
  return { range, service }
}

export const currentScope = (): Scope => {
  const { range, service } = useUi.getState()
  return { range, service }
}
