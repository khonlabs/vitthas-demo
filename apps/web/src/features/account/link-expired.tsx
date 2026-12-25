import { notFound } from '@tanstack/react-router'
import { Link2Off } from 'lucide-react'
import { TextLink } from '~/components/page'
import { EmptyState } from '~/components/states'
import { isExpired } from '~/lib/api-error'

/** For loaders. An expired link is normal, so the page answers 404 and not 500, which would mean Vitthas broke. */
export const notFoundWhenExpired = (error: unknown): never => {
  throw isExpired(error) ? notFound() : error
}

/** An invite or password link that no longer works. Trying again won't help, so show what to do instead. */
export const LinkExpired = () => (
  <EmptyState
    icon={Link2Off}
    title={<h1>This link no longer works</h1>}
    action={<TextLink to="/login">Go to sign in</TextLink>}
  >
    It has expired or was already used. Ask the person who sent it for a new one.
  </EmptyState>
)
