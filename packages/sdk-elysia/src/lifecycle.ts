import { layerOf, NOTABLE_MS, type RequestLayer, type StepOptions } from '@vitthas/sdk'
import { NATIVE } from '@vitthas/semantics'
import type { InternalRoute, TraceHandler } from 'elysia'
import type { RequestTrace } from './request'

type Lifecycle = Parameters<TraceHandler>[0]
type Phase = Parameters<NonNullable<Parameters<Lifecycle['onHandle']>[0]>>[0]
type Hook = Parameters<NonNullable<Parameters<Phase['onEvent']>[0]>>[0]

/** มี hook ชนิดนี้อย่างน้อยหนึ่งตัว Elysia จึงใส่คำตอบของ handler ใน `context.response` ทันทีที่ได้ */
export function keepResponse() {}

/** hook สองชนิดนี้เปลี่ยน context เป็น object ใหม่ที่ `.trace()` ไม่ได้รับ จึงดูจาก context เดิมไม่ได้ว่าใครตอบ */
const REPLACES_CONTEXT = ['mapDerive', 'mapResolve']

/**
 * guard ที่ตอบคำขอเองทำให้ Elysia แจ้งว่า handler เริ่มแล้วจบ ทั้งที่ไม่ได้เรียก
 * ต่างจากที่เรียกจริงตรงที่ยังไม่มีคำตอบใน context
 */
function answeredByGuard({ hooks }: InternalRoute, context: object) {
  const { transform = [], beforeHandle = [] } = hooks
  if (beforeHandle.length === 0 || 'response' in context) return false
  return ![...transform, ...beforeHandle].some(({ subType }) => REPLACES_CONTEXT.includes(subType))
}

/** Elysia ใช้ชื่อนี้กับฟังก์ชันที่ไม่มีชื่อ */
const ANONYMOUS = ['', 'anonymous']
const nameOr = (name: string, fallback: string) => (ANONYMOUS.includes(name) ? fallback : name)

const SCHEMAS = ['body', 'headers', 'params', 'query', 'cookie']

const schemasOf = ({ hooks }: InternalRoute) =>
  SCHEMAS.filter(
    (part) =>
      hooks[part] || hooks.standaloneValidator?.some((schema: Record<string, unknown>) => schema[part]),
  )

const routeKey = (method: string, path: string) => `${method} ${path}`

/** ค้นหา route ที่ลงทะเบียนไว้ แอปเพิ่ม route ได้หลังจากเริ่มรับคำขอแล้ว จึงสร้างดัชนีใหม่เมื่อจำนวนเปลี่ยน */
export function routeIndex(routes: () => InternalRoute[]) {
  let index = new Map<string, InternalRoute>()
  let size = 0
  return (method: string, path: string) => {
    const registered = routes()
    if (registered.length !== size) {
      size = registered.length
      index = new Map(registered.map((route) => [routeKey(route.method, route.path), route]))
    }
    return index.get(routeKey(method, path)) ?? index.get(routeKey('ALL', path))
  }
}

/** แปลงวงจรชีวิตของ Elysia เป็นชั้นกลาง */
export function traceLifecycle(
  { cursor }: RequestTrace,
  lifecycle: Lifecycle,
  findRoute: ReturnType<typeof routeIndex>,
) {
  const { context } = lifecycle
  const route = () => findRoute(context.request.method, context.route)
  const stepOf = (name: string, fallback: RequestLayer, native: string): StepOptions => ({
    name: nameOr(name, native),
    layer: layerOf(name, fallback),
    native,
  })

  /** error ที่เกิดระหว่างช่วงเป็นของขั้นตอนที่เปิดอยู่ Elysia แจ้งช่วงที่จบไปแล้วซ้ำอีกครั้งด้วย error เดียวกัน */
  const watch = (phase: Phase) => phase.onStop(({ error }) => error && cursor.leave(error))
  const eachHook = (describe: (hook: Hook) => StepOptions) => (phase: Phase) => {
    phase.onEvent((hook) => {
      if (hook.name === keepResponse.name) return
      cursor.enter(describe(hook))
      hook.onStop(({ error }) => cursor.leave(error ?? undefined))
    })
    watch(phase)
  }
  const middleware = (native: string) => eachHook(({ name }) => stepOf(name, 'middleware', native))

  lifecycle.onRequest(middleware('onRequest hook'))

  lifecycle.onParse((phase) => {
    cursor.enter({ name: 'parse body', layer: 'pipe', native: 'onParse', notableMs: NOTABLE_MS })
    phase.onStop(({ error }) => cursor.leave(error ?? undefined))
  })

  lifecycle.onTransform((phase) => {
    eachHook(({ name, index }) => {
      const isDerive = /derive/i.test(route()?.hooks.transform?.[index]?.subType ?? '')
      return isDerive
        ? stepOf(name, 'middleware', NATIVE.elysia.interceptor)
        : stepOf(name, 'pipe', 'transform')
    })(phase)
    // Elysia ตรวจ schema ต่อจากช่วงนี้โดยไม่แจ้ง ช่วงถัดไปหรือ error จะเป็นตัวปิด
    let done = false
    phase.onStop(({ error }) => {
      const registered = done || error ? undefined : route()
      done = true
      const parts = registered ? schemasOf(registered) : []
      if (parts.length > 0) {
        cursor.enter({ name: `validate ${parts.join(', ')}`, layer: 'pipe', native: NATIVE.elysia.pipe })
      }
    })
  })

  lifecycle.onBeforeHandle((phase) => {
    cursor.leave()
    eachHook(({ name, index }) => {
      const isResolve = /resolve/i.test(route()?.hooks.beforeHandle?.[index]?.subType ?? '')
      return stepOf(name, 'guard', isResolve ? 'resolve' : NATIVE.elysia.guard)
    })(phase)
  })

  lifecycle.onHandle((phase) => {
    cursor.enter({
      name: nameOr(phase.name, `${context.request.method} ${context.route}`),
      layer: 'handler',
      native: NATIVE.elysia.handler,
    })
    phase.onStop(({ error }) => {
      const registered = route()
      if (!error && registered && answeredByGuard(registered, context)) cursor.discard()
      else cursor.leave(error ?? undefined)
    })
  })

  lifecycle.onAfterHandle(middleware('onAfterHandle hook'))
  lifecycle.onMapResponse(middleware('mapResponse hook'))
  lifecycle.onError(middleware('onError hook'))
}
