/**
 * Saves the issues that detectors found in the simulated systems for testing. Run `bun run seed` and wait for all issues to show first.
 *
 *   bun packages/ai/evaluation/collect.ts
 */
import { join } from 'node:path'
import { connectPostgres } from '@vitthas/postgres'
import { readEnv } from '@vitthas/runtime'

const postgres = connectPostgres(readEnv().DATABASE_URL)
const issues = await postgres.query.issue.findMany({
  columns: { kind: true, title: true, evidence: true },
  orderBy: { kind: 'asc', title: 'asc' },
})
// With a single piece of evidence the model cannot cite the wrong one, so it tells us little
const kept = issues.filter(({ evidence }) => evidence.length > 1)
await Bun.write(join(import.meta.dir, 'issues.json'), JSON.stringify(kept, null, 1))
console.log(`Saved ${kept.length} issues`)
await postgres.close()
