import { type Adapter, sdkFile } from '@vitthas/semantics'

/** ใช้แทน key จริงเมื่อไม่มีให้แสดง เพราะ key เห็นได้ครั้งเดียวตอนสร้าง */
export const KEY_PLACEHOLDER = 'vt_YOUR_API_KEY'

export type Setup = Adapter | 'standard'

type Connection = { endpoint: string; apiKey?: string }

/** SDK ของ Vitthas ส่งแค่ trace อยู่แล้ว ส่วน OpenTelemetry มาตรฐานต้องบอก */
const TRACES_ONLY = `OTEL_METRICS_EXPORTER=none
OTEL_LOGS_EXPORTER=none
`

/** ตัวแปรมาตรฐานของ OpenTelemetry ใช้ได้ทั้งกับ SDK ของ Vitthas และ SDK ของทุกภาษา */
export const envFile = (setup: Setup, { endpoint, apiKey = KEY_PLACEHOLDER }: Connection) =>
  `OTEL_SERVICE_NAME=my-api
OTEL_EXPORTER_OTLP_ENDPOINT=${endpoint}
OTEL_EXPORTER_OTLP_HEADERS=x-vitthas-key=${apiKey}
${setup === 'standard' ? TRACES_ONLY : ''}
# เปลี่ยนทุกครั้งที่ deploy เพื่อให้รู้ว่าปัญหาเริ่มจากเวอร์ชันไหน
OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0`

/** ส่งชุดว่าง จึงตรวจที่อยู่และ key ได้โดยไม่มีข้อมูลปลอมเข้าไปในโปรเจกต์ */
export const testCommand = ({ endpoint, apiKey = KEY_PLACEHOLDER }: Connection) =>
  `curl -i ${endpoint}/v1/traces -H "x-vitthas-key: ${apiKey}" -H "content-type: application/json" -d "{}"`

/** ที่อยู่ที่แอปใน Docker มองไม่เห็น */
export const isLocal = (endpoint: string) => ['localhost', '127.0.0.1'].includes(new URL(endpoint).hostname)

type Guide = { title: string; note: string; file: string; code: string }

const GUIDES: Record<Adapter, Guide> = {
  elysia: {
    title: 'ใส่ไว้ก่อน route แรก',
    note: 'ใช้กับ Elysia v1 ถ้าอยากเห็นเวลาของแต่ละ service ให้เรียก traceService(OrderService) เพิ่ม',
    file: 'src/index.ts',
    code: `import { vitthas } from '@vitthas/elysia'
import { Elysia } from 'elysia'

const app = new Elysia().use(vitthas())`,
  },
  nestjs: {
    title: 'เพิ่มใน module หลัก',
    note: 'ใช้กับ NestJS 11 ขึ้นไป ไม่ต้องแก้ controller หรือ provider',
    file: 'src/app.module.ts',
    code: `import { Module } from '@nestjs/common'
import { VitthasModule } from '@vitthas/nestjs'

@Module({
  imports: [VitthasModule.forRoot()],
})
export class AppModule {}`,
  },
}

/** ตัวรับ trace แจก SDK เอง จึงไม่ต้องมีบัญชีหรือ registry อื่น */
export const adapterGuide = (adapter: Adapter, endpoint: string) => ({
  install: `bun add ${endpoint}/sdk/${sdkFile(adapter)}`,
  ...GUIDES[adapter],
})

const AUTO = '@opentelemetry/auto-instrumentations-node'

export const STANDARD_COMMANDS = `bun add @opentelemetry/api ${AUTO}
bun --preload ${AUTO}/register app.js`
