/**
 * A new page waits for its data before it shows. Changing a filter on the same page doesn't wait.
 * useQuery in the page keeps the old data until the new data arrives, and reports it when loading fails.
 */
export async function awaitOnEnter(cause: 'enter' | 'stay' | 'preload', ...data: Promise<unknown>[]) {
  const loaded = Promise.all(data)
  if (cause === 'stay') loaded.catch(() => {})
  else await loaded
}
