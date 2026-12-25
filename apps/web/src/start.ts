import { createSerializationAdapter } from '@tanstack/react-router'
import { createStart } from '@tanstack/react-start'
import { ApiError } from './lib/api-error'

/** An error while rendering on the server must reach the browser with its status, so the page knows whether trying again makes sense. */
const apiErrorAdapter = createSerializationAdapter({
  key: 'api-error',
  test: (value): value is ApiError => value instanceof ApiError,
  toSerializable: ({ status, message }) => ({ status, message }),
  fromSerializable: ({ status, message }) => new ApiError(status, message),
})

export const startInstance = createStart(() => ({ serializationAdapters: [apiErrorAdapter] }))
