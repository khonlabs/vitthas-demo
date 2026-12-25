import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark' | 'system'
/** framework = เห็นทุกชั้นจาก adapter, plain = เห็นเฉพาะ span HTTP และ DB */
export type TraceView = 'framework' | 'plain'

type UiState = {
  theme: Theme
  traceView: TraceView
  sidebarOpen: boolean
  nextStepsHidden: boolean
  commandOpen: boolean
  setTheme: (theme: Theme) => void
  setTraceView: (view: TraceView) => void
  setSidebarOpen: (open: boolean) => void
  hideNextSteps: () => void
  setCommandOpen: (open: boolean) => void
}

/** สถานะของหน้าจอเท่านั้น ข้อมูลอยู่ใน TanStack Query และตัวกรองอยู่ใน URL */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: 'light',
      traceView: 'framework',
      sidebarOpen: true,
      nextStepsHidden: false,
      commandOpen: false,
      setTheme: (theme) => set({ theme }),
      setTraceView: (traceView) => set({ traceView }),
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      hideNextSteps: () => set({ nextStepsHidden: true }),
      setCommandOpen: (commandOpen) => set({ commandOpen }),
    }),
    {
      name: 'vitthas-ui',
      // เรียก rehydrate() เองหลัง mount เพื่อให้ HTML จาก server ตรงกับรอบแรกใน browser
      skipHydration: true,
      partialize: ({ theme, traceView, sidebarOpen, nextStepsHidden }) => ({
        theme,
        traceView,
        sidebarOpen,
        nextStepsHidden,
      }),
    },
  ),
)
