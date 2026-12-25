import { treaty } from '@elysia/eden'
import { notFound } from '@tanstack/react-router'
import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'
import type {
  AcceptInvitationInput,
  AlertCondition,
  AlertInput,
  AlertTarget,
  ChangePasswordInput,
  CreateApiKeyInput,
  CreateProjectInput,
  HealthCheckSettings,
  InviteInput,
  IssueStatus,
  OrganizationInput,
  OrganizationRole,
  ProfileInput,
  Range,
  RequestFilter,
  ResetPasswordInput,
  SamplingPolicy,
  SaveAiSettingInput,
  SetupInput,
  SignInInput,
  SmtpSettings,
} from '@vitthas/contracts'
import { app } from '~/server'
import type { App } from '~/server/app'
import { ApiError } from './api-error'
import type { RequestsSearch, Scope } from './search'

/*
 * The only place where the UI talks to data. Rendering on the server calls the app in memory, the browser goes over HTTP.
 * Text that looks like a date must stay text, so parseDate is off.
 */
const client = createIsomorphicFn()
  .server(() => {
    // The API needs to know who is asking and from which address, as when the browser calls it directly
    const headers = { cookie: getRequestHeader('cookie') ?? '', host: getRequestHeader('host') ?? '' }
    return treaty(app, { parseDate: false, headers }).api
  })
  .client(() => treaty<App>(window.location.origin, { parseDate: false }).api)

const OFFLINE = "Can't reach the server. Check your connection and try again."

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
  401: 'Wrong email or password.',
  429: 'Too many attempts. Wait a minute and try again.',
}

/** Better Auth endpoints are not in the app's types. Only called from the browser, because the cookie has to come back. */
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
  setUp: (input: SetupInput) => read(client().setup.post(input)),
  signIn: (input: SignInInput) => authenticate('sign-in/email', input),
  signOut: () => authenticate('sign-out', {}),
  updateProfile: (input: ProfileInput) => read(client().account.patch(input)),
  changePassword: (input: ChangePasswordInput) => read(client().account.password.post(input)),
  invitation: (token: string) => read(client().invitations({ token }).get()),
  acceptInvitation: (token: string, input: AcceptInvitationInput) =>
    read(client().invitations({ token }).accept.post(input)),
  joinOrganization: (token: string) => read(client().invitations({ token }).join.post()),
  createPasswordReset: (user: string) => read(client().users({ user })['password-reset'].post()),
  passwordReset: (token: string) => read(client()['password-resets']({ token }).get()),
  resetPassword: (token: string, input: ResetPasswordInput) =>
    read(client()['password-resets']({ token }).post(input)),

  organizations: () => read(client().organizations.get()),
  createOrganization: (input: OrganizationInput) => read(client().organizations.post(input)),
  renameOrganization: (organization: string, input: OrganizationInput) =>
    read(client().organizations({ organization }).patch(input)),
  deleteOrganization: (organization: string) => read(client().organizations({ organization }).delete()),
  members: (organization: string) => read(client().organizations({ organization }).members.get()),
  setMemberRole: (organization: string, member: string, role: OrganizationRole) =>
    read(client().organizations({ organization }).members({ member }).patch({ role })),
  removeMember: (organization: string, member: string) =>
    read(client().organizations({ organization }).members({ member }).delete()),
  invitations: (organization: string) => read(client().organizations({ organization }).invitations.get()),
  invite: (organization: string, input: InviteInput) =>
    read(client().organizations({ organization }).invitations.post(input)),
  revokeInvitation: (organization: string, invitation: string) =>
    read(client().organizations({ organization }).invitations({ invitation }).delete()),

  projects: () => read(client().projects.get()),
  createProject: (organization: string, input: CreateProjectInput) =>
    read(client().organizations({ organization }).projects.post(input)),
  createSample: (organization: string) =>
    read(client().organizations({ organization })['sample-project'].post()),
  projectSummaries: (organization: string, range: Range) =>
    read(client().organizations({ organization }).summaries.get({ query: { range } })),
  renameProject: (project: string, input: CreateProjectInput) =>
    read(client().projects({ project }).patch(input)),
  deleteProject: (project: string) => read(client().projects({ project }).delete()),
  connection: (project: string) => read(client().projects({ project }).connection.get()),
  createApiKey: (project: string, input: CreateApiKeyInput) =>
    read(client().projects({ project })['api-keys'].post(input)),
  revokeApiKey: (project: string, key: string) =>
    read(client().projects({ project })['api-keys']({ key }).delete()),
  activity: (project: string) => read(client().projects({ project }).activity.get()),

  overview: (scope: Scope) => {
    const { project, query } = scoped(scope)
    return read(project.overview.get({ query }))
  },
  serviceMap: (project: string, range: Range) =>
    read(client().projects({ project })['service-map'].get({ query: { range } })),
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
  explanation: (project: string, issue: string) =>
    read(client().projects({ project }).issues({ issue }).explanation.get()),
  requestExplanation: (project: string, issue: string) =>
    read(client().projects({ project }).issues({ issue }).explanation.post()),

  deploys: (project: string, service: string) =>
    read(client().projects({ project }).deploys.get(serviceQuery(service))),
  deploy: (project: string, deploy: string) => read(client().projects({ project }).deploys({ deploy }).get()),

  alerts: (project: string) => read(client().projects({ project }).alerts.get()),
  firingAlerts: (project: string) => read(client().projects({ project }).alerts.firing.get()),
  alertChannels: (project: string) => read(client().projects({ project }).alerts.channels.get()),
  testAlert: (project: string, target: AlertTarget) =>
    read(client().projects({ project }).alerts.test.post(target)),
  previewAlert: (project: string, condition: AlertCondition) =>
    read(client().projects({ project }).alerts.preview.post(condition)),
  createAlert: (project: string, input: AlertInput) =>
    read(client().projects({ project }).alerts.post(input)),
  updateAlert: (project: string, alert: string, input: AlertInput) =>
    read(client().projects({ project }).alerts({ alert }).put(input)),
  toggleAlert: (project: string, alert: string, enabled: boolean) =>
    read(client().projects({ project }).alerts({ alert }).patch({ enabled })),
  deleteAlert: (project: string, alert: string) =>
    read(client().projects({ project }).alerts({ alert }).delete()),

  healthCheckSettings: (project: string) => read(client().projects({ project })['health-checks'].get()),
  saveHealthCheckSettings: (project: string, settings: HealthCheckSettings) =>
    read(client().projects({ project })['health-checks'].put(settings)),
  previewHealthChecks: (project: string, settings: HealthCheckSettings) =>
    read(client().projects({ project })['health-checks'].preview.post(settings)),

  samplingPolicy: (project: string) => read(client().projects({ project }).sampling.get()),
  saveSamplingPolicy: (project: string, policy: SamplingPolicy) =>
    read(client().projects({ project }).sampling.put(policy)),
  previewSampling: (project: string, policy: SamplingPolicy) =>
    read(client().projects({ project }).sampling.preview.post(policy)),

  emailSettings: () => read(client().settings.email.get()),
  saveEmailSettings: (input: SmtpSettings) => read(client().settings.email.put(input)),
  removeEmailSettings: () => read(client().settings.email.delete()),
  testEmailSettings: (input: SmtpSettings) => read(client().settings.email.test.post(input)),

  aiSetting: (organization: string) => read(client().organizations({ organization }).ai.get()),
  saveAiSetting: (organization: string, input: SaveAiSettingInput) =>
    read(client().organizations({ organization }).ai.put(input)),
  removeAiSetting: (organization: string) => read(client().organizations({ organization }).ai.delete()),
}
