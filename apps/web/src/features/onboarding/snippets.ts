/** ใช้แทน key จริงเมื่อไม่มีให้แสดง เพราะ key เห็นได้ครั้งเดียวตอนสร้าง */
export const KEY_PLACEHOLDER = 'vt_YOUR_API_KEY'

type Connection = { endpoint: string; apiKey?: string }

/** ตัวแปรมาตรฐานของ OpenTelemetry จึงใช้ได้กับ SDK ทุกภาษา ไม่ต้องมี SDK ของ Vitthas */
export const envFile = ({ endpoint, apiKey = KEY_PLACEHOLDER }: Connection) => `OTEL_SERVICE_NAME=my-api
OTEL_EXPORTER_OTLP_ENDPOINT=${endpoint}
OTEL_EXPORTER_OTLP_HEADERS=x-vitthas-key=${apiKey}
OTEL_METRICS_EXPORTER=none
OTEL_LOGS_EXPORTER=none

# เปลี่ยนทุกครั้งที่ deploy เพื่อให้รู้ว่าปัญหาเริ่มจากเวอร์ชันไหน
OTEL_RESOURCE_ATTRIBUTES=service.version=1.0.0`

export const NODE_COMMANDS = `npm install @opentelemetry/api @opentelemetry/auto-instrumentations-node
node --env-file=.env --require @opentelemetry/auto-instrumentations-node/register app.js`
