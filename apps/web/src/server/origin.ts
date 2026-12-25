const READ_ONLY = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Addresses that can open this web app. Without PUBLIC_URL it works from any address that reaches this machine,
 * such as localhost or a local IP. Requests from another site have an Origin that differs from Host, so they are still told apart.
 */
export function trustedOrigins(headers: Headers, publicUrl?: string) {
  const host = headers.get('host')
  return [
    ...(host ? [`http://${host}`, `https://${host}`] : []),
    ...(publicUrl ? [new URL(publicUrl).origin] : []),
  ]
}

/** SameSite=Lax cookies are still sent from another app on a different localhost port, so check Origin before changing data. */
export function isForeignWrite({ method, headers }: Request, publicUrl?: string) {
  const origin = headers.get('origin')
  return !!origin && !READ_ONLY.has(method) && !trustedOrigins(headers, publicUrl).includes(origin)
}
