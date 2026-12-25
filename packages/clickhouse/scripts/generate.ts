/** Generates types from the real schema after migrate. The result is committed, so builds need no database. */
import { $ } from 'bun'

const TABLES = ['requests', 'spans', 'exceptions', 'request_stats_1m', 'service_versions', 'error_groups']
const OUTPUT = 'src/schema.generated.ts'

await $`hypequery --no-telemetry generate --output ${OUTPUT} --tables ${TABLES.join(',')}`.env({
  ...process.env,
  CLICKHOUSE_URL: process.env.CLICKHOUSE_URL ?? 'http://localhost:8123',
  CLICKHOUSE_USERNAME: process.env.CLICKHOUSE_USER ?? 'vitthas',
  CLICKHOUSE_PASSWORD: process.env.CLICKHOUSE_PASSWORD ?? 'vitthas',
  CLICKHOUSE_DATABASE: process.env.CLICKHOUSE_DB ?? 'vitthas',
})
