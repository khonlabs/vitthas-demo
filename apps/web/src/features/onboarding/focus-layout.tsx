import type { ReactNode } from 'react'
import { BrandMark } from '~/components/shell/brand-mark'

export function FocusLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <p className="flex items-center gap-2.5 px-5 py-5 text-lg font-semibold sm:px-8">
        <BrandMark /> Vitthas
      </p>
      <main className="page-surface flex-1 px-4 pt-8 pb-16 sm:pt-[8vh]">{children}</main>
    </div>
  )
}
