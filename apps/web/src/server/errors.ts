import { HTTPError } from 'elysia'

/* Users see the text in `detail` as is, so it has to say what happened and what to do next */

export class NotFoundError extends HTTPError.id('not-found', 404) {
  readonly detail = "We can't find what you opened. The link may be mistyped, or the data may have expired."
}

export class AdminOnlyError extends HTTPError.id('admin-only', 403) {
  readonly detail = 'Only the admin, the person who installed Vitthas, can use this.'
}

export class OwnerOnlyError extends HTTPError.id('owner-only', 403) {
  readonly detail = 'Only an organization owner can do this. Ask an owner to do it or to change your role.'
}

export class ForeignOriginError extends HTTPError.id('foreign-origin', 403) {
  readonly detail =
    'This request came from another address, so it was blocked. If Vitthas runs behind a reverse proxy, set PUBLIC_URL to the address you open.'
}

/** The worker saves new errors as issues every few seconds, so the web app can see an error first */
export class IssueNotSavedError extends HTTPError.id('issue-not-saved', 409) {
  readonly detail = 'This error is still being saved. Try again in a few seconds.'
}

export class AlreadySetUpError extends HTTPError.id('already-set-up', 409) {
  readonly detail =
    'This system is already set up. Sign in, or ask the person who installed it for an invite link.'
}

export class EmailTakenError extends HTTPError.id('email-taken', 409) {
  readonly detail = 'This email already has an account.'
}

export class AlreadyMemberError extends HTTPError.id('already-member', 409) {
  readonly detail = 'The person with this email is already in the organization.'
}

export class LastOwnerError extends HTTPError.id('last-owner', 409) {
  readonly detail = 'An organization needs at least one owner. Make someone else an owner first.'
}

export class WrongAccountError extends HTTPError.id('wrong-account', 403) {
  readonly detail = 'This link invites another email. Sign in with the invited email first.'
}

export class WrongPasswordError extends HTTPError.id('wrong-password', 400) {
  readonly detail = 'Your current password is wrong.'
}

export class LinkExpiredError extends HTTPError.id('link-expired', 410) {
  readonly detail = 'This link has expired or was already used. Ask the sender for a new one.'
}

export class AiNotConnectedError extends HTTPError.id('ai-not-connected', 409) {
  readonly detail = 'AI is not connected yet. An owner of this organization can connect it in Settings.'
}

/** A real connection test failed, so the message depends on the cause */
export class AiConnectionError extends HTTPError.id('ai-connection', 422) {
  constructor(readonly detail: string) {
    super()
  }
}

/** A saved password only works for the same server. Otherwise changing the address would leak it to a new place. */
export class SmtpPasswordRequiredError extends HTTPError.id('smtp-password-required', 422) {
  readonly detail = 'Enter the password too. There is no saved password for this server and username.'
}

/** Uses 422 because some reverse proxies replace a 502 answer with their own page, hiding the cause from the user */
export class NotDeliveredError extends HTTPError.id('not-delivered', 422) {
  constructor(readonly detail: string) {
    super()
  }
}
