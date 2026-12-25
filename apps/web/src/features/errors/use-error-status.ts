import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { ErrorGroup, IssueStatus } from '@vitthas/contracts'
import { toast } from 'sonner'
import { api } from '~/lib/api'
import { isStillSaving } from '~/lib/api-error'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'

export const STATUS_LABEL: Record<IssueStatus, string> = {
  open: 'ยังไม่แก้',
  resolved: 'แก้แล้ว',
  ignored: 'เลิกติดตาม',
}

/** นานพอให้อ่านแล้วกดเลิกทำทัน */
const UNDO_MS = 10_000

type Change = { group: ErrorGroup; status: IssueStatus }

/** เปลี่ยนสถานะโดยแสดงผลทันที แล้วให้ย้อนกลับได้จาก toast */
export function useErrorStatus() {
  const { project } = useScope()
  const client = useQueryClient()
  const errorsKey = ['errors', project]
  const { mutate } = useMutation({
    mutationFn: ({ group, status }: Change) => api.setErrorStatus(project, group.fingerprint, status),
    // หน้าจอเปลี่ยนให้เห็นแล้ว ผู้ใช้จึงไม่ต้องรู้ว่าข้อผิดพลาดที่เพิ่งเกิดต้องรอ worker อีกหนึ่งรอบ
    retry: (failures, error) => isStillSaving(error) && failures < 8,
    retryDelay: 2000,
    onMutate: async ({ group, status }) => {
      const lists = { queryKey: [...errorsKey, 'list'] }
      const detailKey = queries.error(project, group.fingerprint).queryKey
      await client.cancelQueries({ queryKey: errorsKey })
      const previous = client.getQueriesData({ queryKey: errorsKey })
      client.setQueriesData<ErrorGroup[]>(lists, (groups) =>
        groups?.map((g) => (g.fingerprint === group.fingerprint ? { ...g, status } : g)),
      )
      client.setQueryData(detailKey, (detail) => detail && { ...detail, group: { ...detail.group, status } })
      return { previous }
    },
    onSuccess: (_data, { group, status }) => {
      toast.success(`${group.type}: ${STATUS_LABEL[status]}`, {
        duration: UNDO_MS,
        action: { label: 'เลิกทำ', onClick: () => setStatus({ ...group, status }, group.status) },
      })
    },
    onError: (error, _change, context) => {
      for (const [key, data] of context?.previous ?? []) client.setQueryData(key, data)
      toast.error(error.message)
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: errorsKey }),
        client.invalidateQueries({ queryKey: ['overview', project] }),
        client.invalidateQueries({ queryKey: ['project-summaries'] }),
      ]),
  })

  function setStatus(group: ErrorGroup, status: IssueStatus): void {
    mutate({ group, status })
  }
  return setStatus
}
