import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api } from '~/lib/api'
import type { ErrorGroup, ErrorStatus } from '~/schemas'

export const STATUS_LABEL: Record<ErrorStatus, string> = {
  open: 'ยังไม่แก้',
  resolved: 'แก้แล้ว',
  ignored: 'ไม่ติดตาม',
}

type Change = { group: ErrorGroup; status: ErrorStatus }

/** เปลี่ยนสถานะโดยแสดงผลทันที แล้วให้ย้อนกลับได้จาก toast */
export function useErrorStatus() {
  const client = useQueryClient()
  const { mutate } = useMutation({
    mutationFn: ({ group, status }: Change) => api.setErrorStatus(group.fingerprint, status),
    onMutate: async ({ group, status }) => {
      const lists = {
        queryKey: ['errors'],
        predicate: ({ queryKey }: { queryKey: readonly unknown[] }) => queryKey[2] === 'list',
      }
      await client.cancelQueries({ queryKey: ['errors'] })
      const previous = client.getQueriesData<ErrorGroup[]>(lists)
      client.setQueriesData<ErrorGroup[]>(lists, (groups) =>
        groups?.map((g) => (g.fingerprint === group.fingerprint ? { ...g, status } : g)),
      )
      return { previous }
    },
    onError: (_error, _change, context) => {
      for (const [key, groups] of context?.previous ?? []) client.setQueryData(key, groups)
      toast.error('เปลี่ยนสถานะไม่สำเร็จ')
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['errors'] }),
        client.invalidateQueries({ queryKey: ['project-summaries'] }),
      ]),
  })
  return (group: ErrorGroup, status: ErrorStatus) => {
    mutate({ group, status })
    toast.success(`${group.type}: ${STATUS_LABEL[status]}`, {
      action: { label: 'เลิกทำ', onClick: () => mutate({ group, status: group.status }) },
    })
  }
}
