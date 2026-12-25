import { createFileRoute, Outlet } from '@tanstack/react-router'
import { FocusLayout } from '~/features/onboarding/focus-layout'

/** Pages that do one thing at a time, without a menu: first setup, signing in, creating a project. */
export const Route = createFileRoute('/_focus')({
  component: () => (
    <FocusLayout>
      <Outlet />
    </FocusLayout>
  ),
})
