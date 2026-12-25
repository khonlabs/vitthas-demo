import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { CreateApiKeyInput } from '@vitthas/contracts'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'

export function useCreateApiKey(project: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateApiKeyInput) => api.createApiKey(project, input),
    onSuccess: () => queryClient.invalidateQueries(queries.connection(project)),
  })
}
