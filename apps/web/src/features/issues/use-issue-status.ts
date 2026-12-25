import type { Issue } from '@vitthas/contracts'
import { api } from '~/lib/api'
import { useStatusChange } from '~/lib/use-status-change'

export const useIssueStatus = () =>
  useStatusChange<Issue>({
    kind: 'issues',
    send: (project, { id }, status) => api.setIssueStatus(project, id, status),
    patch: (data, { id }, status) => {
      const change = (issue: Issue) => (issue.id === id ? { ...issue, status } : issue)
      return Array.isArray(data) ? (data as Issue[]).map(change) : change(data as Issue)
    },
    nameOf: ({ title }) => title,
  })
