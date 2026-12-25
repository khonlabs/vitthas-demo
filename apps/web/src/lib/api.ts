import { treaty } from '@elysia/eden'
import { notFound } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'
import type {
  AcceptInvitationInput,
  AlertCondition,
  AlertInput,
  ChangePasswordInput,
  CreateApiKeyInput,
  CreateProjectInput,
  InviteInput,
  IssueStatus,
  NewAccountInput,
  ProfileInput,
  Range,
  RequestFilter,
  ResetPasswordInput,
  SamplingPolicy,
  SignInInput,
  UserRole,
} from '@vitthas/contracts'
import { app } from '~/server'
import type { App } from '~/server/app'
import { ApiError } from './api-error'
import type { RequestsSearch, Scope } from './search'

/*
 * จุดเดียวที่หน้าจอคุยกับข้อมูล ตอน render บน server เรียกแอปในหน่วยความจำโดยตรง ใน browser ยิงผ่าน HTTP
 * ข้อความที่หน้าตาเหมือนวันที่ต้องยังเป็นข้อความ จึงปิด parseDate
 */
const client = createIsomorphicFn()
  .server(() => {
    // API ต้องรู้ว่าใครเปิดและเปิดจากที่อยู่ไหน เหมือนตอนที่ browser เรียกเอง
    const headers = { cookie: getRequestHeader('cookie') ?? '', host: getRequestHeader('host') ?? '' }
    return treaty(app, { parseDate: false, headers }).api
  })
  .client(() => treaty<App>(window.location.origin, { parseDate: false }).api)

const OFFLINE = 'ติดต่อเซิร์ฟเวอร์ไม่ได้ ตรวจการเชื่อมต่อแล้วลองใหม่'

type Reply<T> = { data: T; error: null } | { data: null; error: { status: unknown; value: unknown } }

async function read<T>(reply: Promise<Reply<T>>): Promise<T> {
  const { data, error } = await reply
  if (!error) return data as T
  const status = Number(error.status)
  if (status === 404) throw notFound()
  const { detail } = Object(error.value) as { detail?: string }
  throw new ApiError(status, detail ?? OFFLINE)
}

const SIGN_IN_ERRORS: Record<number, string> = {
  401: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง',
  429: 'ลองหลายครั้งเกินไป รอหนึ่งนาทีแล้วลองใหม่',
}

/** endpoint ของ Better Auth อยู่นอก type ของแอป เรียกจาก browser เท่านั้นเพราะต้องรับ cookie กลับมา */
async function authenticate(action: 'sign-in/email' | 'sign-out', body: object) {
  const response = await fetch(`/api/auth/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null)
  if (!response?.ok)
    throw new ApiError(response?.status ?? 0, SIGN_IN_ERRORS[response?.status ?? 0] ?? OFFLINE)
}

const scoped = ({ project, range, service }: Scope) => ({
  project: client().projects({ project }),
  query: { range, service: service === 'all' ? undefined : service },
})
const serviceQuery = (service: string) => ({ query: { service: service === 'all' ? undefined : service } })

export const api = {
  session: () => read(client().session.get()),
  createOwner: (input: NewAccountInput) => read(client().setup.post(input)),
  signIn: (input: SignInInput) => authenticate('sign-in/email', input),
  signOut: () => authenticate('sign-out', {}),
  updateProfile: (input: ProfileInput) => read(client().account.patch(input)),
  changePassword: (input: ChangePasswordInput) => read(client().account.password.post(input)),
  invitation: (token: string) => read(client().invitations({ token }).get()),
  acceptInvitation: (token: string, input: AcceptInvitationInput) =>
    read(client().invitations({ token }).accept.post(input)),
  passwordReset: (token: string) => read(client()['password-resets']({ token }).get()),
  resetPassword: (token: string, input: ResetPasswordInput) =>
    read(client()['password-resets']({ token }).post(input)),

  members: () => read(client().members.get()),
  setMemberRole: (member: string, role: UserRole) => read(client().members({ member }).patch({ role })),
  removeMember: (member: string) => read(client().members({ member }).delete()),
  createPasswordReset: (member: string) => read(client().members({ member })['password-reset'].post()),
  invitations: () => read(client().members.invitations.get()),
  invite: (input: InviteInput) => read(client().members.invitations.post(input)),
  revokeInvitation: (invitation: string) => read(client().members.invitations({ invitation }).delete()),

  projects: () => read(client().projects.get()),
  createProject: (input: CreateProjectInput) => read(client().projects.post(input)),
  createSample: () => read(client().projects.sample.post()),
  renameProject: (project: string, input: CreateProjectInput) =>
    read(client().projects({ project }).patch(input)),
  deleteProject: (project: string) => read(client().projects({ project }).delete()),
  connection: (project: string) => read(client().projects({ project }).connection.get()),
  createApiKey: (project: string, input: CreateApiKeyInput) =>
    read(client().projects({ project })['api-keys'].post(input)),
  revokeApiKey: (project: string, key: string) =>
    read(client().projects({ project })['api-keys']({ key }).delete()),
  activity: (project: string) => read(client().projects({ project }).activity.get()),
  projectSummaries: (range: Range) => read(client().projects.summaries.get({ query: { range } })),

  overview: (scope: Scope) => {
    const { project, query } = scoped(scope)
    return read(project.overview.get({ query }))
  },
  insights: (scope: Scope) => {
    const { project, query } = scoped(scope)
    return read(project.insights.get({ query }))
  },
  points: (scope: Scope, filter: RequestFilter) => {
    const { project, query } = scoped(scope)
    return read(project.points.get({ query: { ...query, ...filter } }))
  },
  timeline: (scope: Scope, filter: RequestFilter) => {
    const { project, query } = scoped(scope)
    return read(project.timeline.get({ query: { ...query, ...filter } }))
  },
  requests: (scope: Scope, search: RequestsSearch) => {
    const { project, query } = scoped(scope)
    return read(project.requests.get({ query: { ...query, ...search } }))
  },
  routes: (scope: Scope) => {
    const { project, query } = scoped(scope)
    return read(project.routes.get({ query }))
  },
  route: (project: string, route: string, range: Range) =>
    read(client().projects({ project }).routes({ route }).get({ query: { range } })),
  trace: (project: string, trace: string) => read(client().projects({ project }).traces({ trace }).get()),

  errors: (project: string, service: string) =>
    read(client().projects({ project }).errors.get(serviceQuery(service))),
  error: (project: string, fingerprint: string) =>
    read(client().projects({ project }).errors({ fingerprint }).get()),
  setErrorStatus: (project: string, fingerprint: string, status: IssueStatus) =>
    read(client().projects({ project }).errors({ fingerprint }).patch({ status })),

  issues: (project: string, service: string) =>
    read(client().projects({ project }).issues.get(serviceQuery(service))),
  issue: (project: string, issue: string) => read(client().projects({ project }).issues({ issue }).get()),
  setIssueStatus: (project: string, issue: string, status: IssueStatus) =>
    read(client().projects({ project }).issues({ issue }).patch({ status })),

  deploys: (project: string, service: string) =>
    read(client().projects({ project }).deploys.get(serviceQuery(service))),
  deploy: (project: string, deploy: string) => read(client().projects({ project }).deploys({ deploy }).get()),

  alerts: (project: string) => read(client().projects({ project }).alerts.get()),
  previewAlert: (project: string, condition: AlertCondition) =>
    read(client().projects({ project }).alerts.preview.post(condition)),
  createAlert: (project: string, input: AlertInput) =>
    read(client().projects({ project }).alerts.post(input)),
  toggleAlert: (project: string, alert: string, enabled: boolean) =>
    read(client().projects({ project }).alerts({ alert }).patch({ enabled })),
  deleteAlert: (project: string, alert: string) =>
    read(client().projects({ project }).alerts({ alert }).delete()),

  samplingPolicy: (project: string) => read(client().projects({ project }).sampling.get()),
  saveSamplingPolicy: (project: string, policy: SamplingPolicy) =>
    read(client().projects({ project }).sampling.put(policy)),
  previewSampling: (project: string, policy: SamplingPolicy) =>
    read(client().projects({ project }).sampling.preview.post(policy)),
}
