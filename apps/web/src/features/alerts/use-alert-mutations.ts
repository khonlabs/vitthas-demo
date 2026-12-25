import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { AlertInput, AlertRule } from '@vitthas/contracts'
import { toast } from 'sonner'
import { api } from '~/lib/api'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'

export function useCreateAlert(onCreated: () => void) {
  const { project } = useScope()
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: AlertInput) => api.createAlert(project, input),
    onSuccess: async (_data, input) => {
      await client.invalidateQueries({ queryKey: ['alerts', project] })
      toast.success(`สร้างกฎ ${input.name} แล้ว`)
      onCreated()
    },
    onError: (error) => toast.error(error.message),
  })
}

/** แก้รายการทันที ถ้าบันทึกไม่ได้จึงคืนค่าเดิม */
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
    // จำนวนในเมนูเปลี่ยนตามด้วย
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
  useOptimisticRules<string>(api.deleteAlert, (rules, id) => rules.filter((r) => r.id !== id), 'ลบกฎแล้ว')
