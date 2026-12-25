import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { IssueStatus } from '@vitthas/contracts'
import { toast } from 'sonner'
import { STATUS_LABEL } from '~/components/status-actions'
import { isStillSaving } from '~/lib/api-error'
import { useScope } from '~/lib/scope'

/** นานพอให้อ่านแล้วกดเลิกทำทัน */
const UNDO_MS = 10_000

/** ข้อมูลที่นับหรือแสดงสถานะของปัญหา */
const AFFECTED = ['issues', 'errors', 'insights', 'overview']

type Options<T> = {
  /** ชนิดของ query ที่แสดงรายการนี้ */
  kind: 'issues' | 'errors'
  send: (project: string, item: T, status: IssueStatus) => Promise<unknown>
  /** ข้อมูลใน cache หลังเปลี่ยนสถานะของรายการนี้ */
  patch: (data: unknown, item: T, status: IssueStatus) => unknown
  nameOf: (item: T) => string
}

/** เปลี่ยนสถานะโดยแสดงผลทันที แล้วให้ย้อนกลับได้จาก toast */
export function useStatusChange<T extends { status: IssueStatus }>({
  kind,
  send,
  patch,
  nameOf,
}: Options<T>) {
  const { project } = useScope()
  const client = useQueryClient()
  const queryKey = [kind, project]
  const { mutate } = useMutation({
    mutationFn: ({ item, status }: { item: T; status: IssueStatus }) => send(project, item, status),
    // หน้าจอเปลี่ยนให้เห็นแล้ว ผู้ใช้จึงไม่ต้องรู้ว่าข้อผิดพลาดที่เพิ่งเกิดต้องรอ worker อีกหนึ่งรอบ
    retry: (failures, error) => isStillSaving(error) && failures < 8,
    retryDelay: 2000,
    onMutate: async ({ item, status }) => {
      await client.cancelQueries({ queryKey })
      const previous = client.getQueriesData({ queryKey })
      client.setQueriesData({ queryKey }, (data: unknown) => data && patch(data, item, status))
      return { previous }
    },
    onSuccess: (_data, { item, status }) => {
      toast.success(`${nameOf(item)}: ${STATUS_LABEL[status]}`, {
        duration: UNDO_MS,
        action: { label: 'เลิกทำ', onClick: () => setStatus({ ...item, status }, item.status) },
      })
    },
    onError: (error, _change, context) => {
      for (const [key, data] of context?.previous ?? []) client.setQueryData(key, data)
      toast.error(error.message)
    },
    onSettled: () =>
      Promise.all([
        ...AFFECTED.map((name) => client.invalidateQueries({ queryKey: [name, project] })),
        client.invalidateQueries({ queryKey: ['project-summaries'] }),
      ]),
  })

  function setStatus(item: T, status: IssueStatus): void {
    mutate({ item, status })
  }
  return setStatus
}
