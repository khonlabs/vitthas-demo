import { createFileRoute, redirect } from '@tanstack/react-router'

export const Route = createFileRoute('/_app/settings/')({
  beforeLoad: ({ search }) => {
    throw redirect({
      to: search.project ? '/settings/project' : '/settings/organization',
      search,
      replace: true,
    })
  },
})
