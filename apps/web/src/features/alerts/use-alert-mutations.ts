import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AlertInput, AlertRule } from '@vitthas/contracts'
import { toast } from 'sonner'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'

/** Creates a rule, or updates one when `id` is given. */
export function useSaveAlert(id: string | undefined, onSaved: () => void) {
  const { project } = useScope()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: AlertInput) =>
      id ? api.updateAlert(project, id, input) : api.createAlert(project, input),
    onSuccess: async (_data, input) => {
      await client.invalidateQueries({ queryKey: ['alerts', project] })
      toast.success(id ? `Saved ${input.name}` : `Created ${input.name}`)
      onSaved()
    },
    onError: (error) => toast.error(error.message),
  })
}

/** Updates the list right away and restores it if saving fails. */
function useOptimisticRules<T>(
  save: (project: string, value: T) => Promise<unknown>,
  apply: (rules: AlertRule[], value: T) => AlertRule[],
  done?: string,
) {
  const { project } = useScope()
  const client = useQueryClient()
  const { queryKey } = queries.alerts(project)
  return useMutation({
    mutationFn: (value: T) => save(project, value),
    onMutate: async (value) => {
      await client.cancelQueries({ queryKey })
      const previous = client.getQueryData(queryKey)
      client.setQueryData(queryKey, (rules) => rules && apply(rules, value))
      return { previous }
    },
    onSuccess: () => done && toast.success(done),
    onError: (error, _value, context) => {
      client.setQueryData(queryKey, context?.previous)
      toast.error(error.message)
    },
    // The count in the menu changes too
    onSettled: () => client.invalidateQueries({ queryKey: ['alerts', project] }),
  })
}

export const useToggleAlert = () =>
  useOptimisticRules<{ id: string; enabled: boolean }>(
    (project, { id, enabled }) => api.toggleAlert(project, id, enabled),
    (rules, { id, enabled }) =>
      rules.map((r) => (r.id === id ? { ...r, enabled, firing: enabled && r.firing } : r)),
  )

export const useDeleteAlert = () =>
  useOptimisticRules<string>(api.deleteAlert, (rules, id) => rules.filter((r) => r.id !== id), 'Rule deleted')
