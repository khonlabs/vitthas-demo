import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'light' | 'dark' | 'system'
/** framework = every layer from the adapter, plain = only HTTP and DB spans */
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

/** Screen state only. Data lives in TanStack Query and filters live in the URL. */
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
      // rehydrate() is called after mount, so the server's HTML matches the first render in the browser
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
