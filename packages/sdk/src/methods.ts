import { NOTABLE_MS, startJob, startStep, traceCall } from './step'

// biome-ignore lint/suspicious/noExplicitAny: ห่อฟังก์ชันของผู้ใช้โดยไม่รู้ชนิดล่วงหน้า
export type AnyFunction = (...args: any[]) => any

const wrapped = new WeakSet<object>()

/** `call` เรียกฟังก์ชันเดิมด้วย argument เดิม หรือชุดใหม่ที่ส่งให้ */
export type Around<F extends AnyFunction> = (
  call: (args?: Parameters<F>) => ReturnType<F>,
  args: Parameters<F>,
) => ReturnType<F>

/** Proxy คงชื่อ จำนวน argument และ property ที่ library อื่นแปะไว้บนฟังก์ชันโดยไม่ต้องคัดลอกเอง */
export function wrapFunction<F extends AnyFunction>(original: F, around: Around<F>): F {
  if (wrapped.has(original)) return original
  const wrapper = new Proxy(original, {
    apply: (fn, self, args) =>
      around((replaced = args as Parameters<F>) => Reflect.apply(fn, self, replaced), args as Parameters<F>),
  })
  wrapped.add(wrapper)
  return wrapper
}

const BASES = new Set<object>([Object.prototype, Function.prototype])

/** method ของ object รวมที่ได้จาก class แม่ ไม่นับ getter เพราะการอ่านค่าอาจมีผลข้างเคียง */
function* methodsOf(target: object): Generator<[name: string, method: AnyFunction]> {
  const seen = new Set(['constructor'])
  for (let owner = target; owner && !BASES.has(owner); owner = Object.getPrototypeOf(owner)) {
    for (const [name, { value }] of Object.entries(Object.getOwnPropertyDescriptors(owner))) {
      if (seen.has(name)) continue
      seen.add(name)
      if (typeof value === 'function') yield [name, value]
    }
  }
}

/** แทน method ด้วยตัวที่ `replace` คืนมา method ที่ได้จาก class แม่ถูกวางไว้บน `target` class แม่จึงไม่เปลี่ยน */
export function replaceMethods(
  target: object,
  replace: (name: string, method: AnyFunction) => AnyFunction | undefined,
) {
  for (const [name, method] of methodsOf(target)) {
    const replacement = replace(name, method)
    if (!replacement || replacement === method) continue
    const own = Object.getOwnPropertyDescriptor(target, name) ?? { writable: true, configurable: true }
    Object.defineProperty(target, name, { ...own, value: replacement })
  }
}

type Class = abstract new (...args: never[]) => object

/**
 * เก็บเวลาของทุก method ในบริการนี้เป็นชั้น provider ใช้ได้กับ object, class และ static method
 *
 * ```ts
 * export const orders = traceService({ list, create }, 'orders')
 * traceService(OrderService)
 * ```
 */
export function traceService<C extends Class>(service: C): C
export function traceService<T extends object>(service: T, name: string): T
export function traceService(service: object, name = (service as Class).name) {
  const trace = (method: string, fn: AnyFunction) =>
    wrapFunction(fn, (call) =>
      traceCall(
        startStep({
          name: `${name}.${method}`,
          layer: 'provider',
          native: 'service function',
          notableMs: NOTABLE_MS,
        }),
        call,
      ),
    )
  replaceMethods(service, trace)
  if (typeof service === 'function') replaceMethods(service.prototype, trace)
  return service
}

/**
 * งานเบื้องหลังหนึ่งชิ้น เช่นข้อความจากคิวหรือ cron แต่ละครั้งเป็น trace ของตัวเอง
 *
 * ```ts
 * new Worker('receipts', traceJob('receipts', async (job) => { ... }))
 * ```
 */
export const traceJob = <F extends AnyFunction>(name: string, run: F): F =>
  wrapFunction(run, (call) => traceCall(startJob({ name, native: 'job' }), call))
