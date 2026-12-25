import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'

/** Moves on after signing in. Clears everything loaded before, because it may belong to another account. */
export function useSignedIn() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return async (href: string) => {
    queryClient.clear()
    await navigate({ href })
  }
}
