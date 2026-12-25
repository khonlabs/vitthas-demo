import { type AnyFunction, type Around, wrapFunction } from '@vitthas/sdk'

/** decorator ของ NestJS เก็บข้อมูลไว้กับตัวฟังก์ชัน ตัวที่ครอบต้องมีข้อมูลเดียวกัน ไม่อย่างนั้น route หายไป */
export function wrapMethod<F extends AnyFunction>(method: F, around: Around<F>): F {
  const wrapper = wrapFunction(method, around)
  for (const key of Reflect.getMetadataKeys(method)) {
    Reflect.defineMetadata(key, Reflect.getMetadata(key, method), wrapper)
  }
  return wrapper
}
