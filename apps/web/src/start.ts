import { createSerializationAdapter } from '@tanstack/react-router'
import { createStart } from '@tanstack/react-start'
import { ApiError } from './lib/api-error'

/** error ที่เกิดตอน render บน server ต้องถึง browser พร้อม status หน้าจอจึงแยกได้ว่าควรให้ลองใหม่หรือไม่ */
const apiErrorAdapter = createSerializationAdapter({
  key: 'api-error',
  test: (value): value is ApiError => value instanceof ApiError,
  toSerializable: ({ status, message }) => ({ status, message }),
  fromSerializable: ({ status, message }) => new ApiError(status, message),
})

export const startInstance = createStart(() => ({ serializationAdapters: [apiErrorAdapter] }))
