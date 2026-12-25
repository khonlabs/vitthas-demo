import type { ErrorDetail, ErrorGroup } from '@vitthas/contracts'
import { useStatusChange } from '~/hooks/use-status-change'
import { api } from '~/lib/api'

/** The list and the detail page store different shapes but share one status. */
export const useErrorStatus = () =>
  useStatusChange<ErrorGroup>({
    kind: 'errors',
    send: (project, { fingerprint }, status) => api.setErrorStatus(project, fingerprint, status),
    patch: (data, { fingerprint }, status) => {
      const change = (group: ErrorGroup) => (group.fingerprint === fingerprint ? { ...group, status } : group)
      if (Array.isArray(data)) return (data as ErrorGroup[]).map(change)
      const detail = data as ErrorDetail
      return { ...detail, group: change(detail.group) }
    },
    nameOf: ({ type }) => type,
  })
