import {
  type Context,
  context,
  propagation,
  type Span,
  SpanKind,
  SpanStatusCode,
  type TextMapGetter,
  trace,
} from '@opentelemetry/api'
import { getRPCMetadata, type RPCMetadata } from '@opentelemetry/core'
import { getRuntime, now, SCOPE, type Step, type StepOptions, startStep } from '@vitthas/sdk'
import { FW, NATIVE, SDK_VERSION } from '@vitthas/semantics'

/**
 * Elysia บอกว่าแต่ละขั้นตอนเริ่มและจบเมื่อไร แต่ไม่ให้ครอบการเรียก จึงเปลี่ยน context ของช่วงนั้นด้วย `context.with` ไม่ได้
 * ทั้งคำขอจึงใช้ context เดียวที่ชี้ไปยังขั้นตอนที่เปิดอยู่ คำสั่งฐานข้อมูลที่เกิดในช่วงนั้นก็อยู่ใต้ขั้นตอนนั้น
 * ใช้ได้เพราะ Elysia เปิดทีละขั้นตอนเสมอ
 */
export class RequestCursor implements Context {
  readonly #request: Context
  #step: Step | undefined

  constructor(request: Context) {
    this.#request = request
  }

  get #current() {
    return this.#step?.context ?? this.#request
  }

  getValue(key: symbol) {
    return this.#current.getValue(key)
  }

  setValue(key: symbol, value: unknown) {
    return this.#current.setValue(key, value)
  }

  deleteValue(key: symbol) {
    return this.#current.deleteValue(key)
  }

  /** Elysia ไม่แจ้งว่าขั้นตอนจบเมื่อมันตอบคำขอเอง ขั้นตอนถัดไปจึงปิดให้ */
  enter(options: StepOptions) {
    this.leave()
    this.#step = startStep(options)
  }

  leave(error?: unknown) {
    this.#step?.end(error)
    this.discard()
  }

  /** ขั้นตอนที่เปิดไว้แต่ไม่ได้เกิดขึ้นจริง span ที่ไม่จบไม่ถูกส่ง */
  discard() {
    this.#step = undefined
  }
}

const fromHeaders: TextMapGetter<Headers> = {
  get: (headers, key) => headers.get(key) ?? undefined,
  keys: (headers) => [...headers.keys()],
}

function startRequestSpan(request: Request) {
  const { protocol, hostname, port, pathname } = new URL(request.url)
  return trace.getTracer(SCOPE, SDK_VERSION).startSpan(
    request.method,
    {
      kind: SpanKind.SERVER,
      startTime: now(),
      attributes: {
        [FW.name]: getRuntime()?.framework,
        [FW.layer]: 'request',
        [FW.native]: NATIVE.elysia.request,
        'http.request.method': request.method,
        'url.scheme': protocol.slice(0, -1),
        'url.path': pathname,
        'server.address': hostname,
        'server.port': port ? Number(port) : undefined,
      },
    },
    propagation.extract(context.active(), request.headers, fromHeaders),
  )
}

/** คำขอหนึ่งครั้ง ตั้งแต่ Elysia ได้รับจนส่งคำตอบคืน */
export class RequestTrace {
  readonly cursor: RequestCursor
  /** ไม่มีเมื่อแอปรันบน `node:http` ซึ่ง instrumentation มาตรฐานเปิด span ของคำขอไว้แล้ว */
  readonly #span: Span | undefined
  readonly #metadata: RPCMetadata | undefined
  readonly #method: string
  /** context ของ Elysia มี route และ error ที่รู้หลังจากคำขอเริ่มไปแล้ว */
  #elysia: { route?: string; error?: unknown } = {}

  constructor(request: Request) {
    const outer = context.active()
    this.#method = request.method
    this.#metadata = getRPCMetadata(outer)
    this.#span = this.#metadata ? undefined : startRequestSpan(request)
    this.cursor = new RequestCursor(this.#span ? trace.setSpan(outer, this.#span) : outer)
  }

  observe(elysia: { route?: string; error?: unknown }) {
    this.#elysia = elysia
  }

  run<T>(handle: () => T): T {
    try {
      const response = context.with(this.cursor, handle)
      if (!(response instanceof Promise)) {
        this.#end(response)
        return response
      }
      return response.then(
        (value) => {
          this.#end(value)
          return value
        },
        (error) => this.#fail(error),
      ) as T
    } catch (error) {
      return this.#fail(error)
    }
  }

  #end(response: unknown) {
    const { route, error } = this.#elysia
    // ขั้นตอนที่ยังเปิดอยู่คือตัวที่ตอบคำขอเอง หรือ `onRequest` ที่โยน error ซึ่ง Elysia ไม่แจ้งผ่าน trace
    this.cursor.leave(error instanceof Error ? error : undefined)
    if (route && this.#metadata) this.#metadata.route = route
    if (!this.#span) return
    if (route) this.#span.setAttribute('http.route', route).updateName(`${this.#method} ${route}`)
    if (response instanceof Response) {
      this.#span.setAttribute('http.response.status_code', response.status)
      if (response.status >= 500) this.#span.setStatus({ code: SpanStatusCode.ERROR })
    }
    this.#span.end(now())
  }

  #fail(error: unknown): never {
    this.cursor.leave(error)
    this.#span?.setStatus({ code: SpanStatusCode.ERROR })
    this.#span?.end(now())
    throw error
  }
}
