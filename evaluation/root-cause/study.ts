/**
 * Runs the study with one participant: prepares the data, keeps time and saves the answers. README.md explains how to run it.
 * Needs `bun run dev` and the first account in the web app.
 *
 *   bun run study 1       participant number 1
 */
import { mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { connectPostgres, createProject } from '@vitthas/postgres'
import { isSameProblem } from '../detection/score'
import { INCIDENTS } from '../incidents/incidents'
import { createRepository, SERVICES } from '../incidents/repository'
import { ask, askNumber, askYesNo, choose, closeTerminal } from './ask'
import { type Assignment, assignmentsOf, PRACTICE, TIME_LIMIT_MS } from './plan'
import { loadRecording, type Recording, replay } from './recording'
import { type Answer, hasSession, saveSession } from './session'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    web: { type: 'string', default: 'http://localhost:3000' },
    ingest: { type: 'string', default: 'http://localhost:4318' },
    database: { type: 'string', default: 'postgres://vitthas:vitthas@localhost:5432/vitthas' },
  },
})
const participant = Number(positionals[0])
if (!Number.isInteger(participant) || participant < 1)
  throw new Error('Give a participant number, for example: bun run study 1')
if (await hasSession(participant))
  throw new Error(`Participant ${participant} already has results. Use the next number.`)

const HISTORY_MS = 7 * 24 * 60 * 60_000
const DETECTION_LIMIT_MS = 3 * 60_000
const clock = (time: number, timeZone?: string) =>
  new Date(time).toLocaleTimeString('en-GB', { timeStyle: 'short', timeZone })
const solutionOf = (incident: string) => INCIDENTS.find(({ id }) => id === incident)!
const postgres = connectPostgres(values.database)
const directory = join(tmpdir(), 'vitthas-study', `P${participant}`)

type Prepared = Assignment & { recording: Recording; materials: string }

/**
 * The data arrives all at once, so the worker has to finish first. Otherwise participants would see a screen without the
 * problem. Counting issues is not enough, because errors from a restarting service are found before a slower route is.
 */
async function untilDetected(projectId: string, incident: string) {
  const { expected } = solutionOf(incident)
  for (const deadline = Date.now() + DETECTION_LIMIT_MS; Date.now() < deadline; await Bun.sleep(1_000)) {
    const issues = await postgres.query.issue.findMany({ where: { projectId } })
    if (expected.every((problem) => issues.some((issue) => isSameProblem(problem, issue)))) return
  }
  throw new Error(
    `Not every expected issue was found for ${incident}. Check that bun run dev is running and the worker has no errors.`,
  )
}

/** Both tools come with the code and its git history, because real developers always have them. Only logs or Vitthas differ. */
async function prepare(assignment: Assignment, name: string, organizationId: string): Promise<Prepared> {
  const recording = await loadRecording(assignment.incident, Date.now())
  const { startedAt, deploys } = recording.played
  const folder = join(directory, name.replaceAll(' ', '-'))
  const repository = await createRepository(join(folder, 'code'), startedAt - HISTORY_MS)
  for (const deploy of deploys) await repository.apply(deploy, deploy.at)

  if (assignment.tool === 'log') {
    await mkdir(join(folder, 'logs'))
    for (const service of SERVICES)
      await Bun.write(join(folder, 'logs', `${service}.log`), recording.logs[service])
    return { ...assignment, recording, materials: `the folder ${folder} with code and logs` }
  }
  const { project, apiKey } = await createProject(postgres, { organizationId, name })
  await replay(recording, values.ingest, apiKey.secret)
  await untilDetected(project.id, assignment.incident)
  return {
    ...assignment,
    recording,
    materials: `${values.web}/?project=${project.slug} and the code in ${folder}/code`,
  }
}

const SERVICE_CHOICES = [
  ...SERVICES.map((service) => ({ label: `The ${service} service`, value: service as string })),
  { label: 'An external service, such as the payment provider', value: 'external' },
]

async function run({ incident, tool, symptom, materials, recording }: Prepared, title: string) {
  const { deploys, startedAt, endedAt } = recording.played
  console.log(`\n${title}, with ${tool === 'log' ? 'logs' : 'Vitthas'}`)
  await ask('Press Enter to start the clock ')
  console.log(`\n  Symptom: ${symptom}`)
  console.log(`  Data: ${materials}`)
  console.log(`  Time range: ${clock(startedAt)} to ${clock(endedAt)}`)
  if (tool === 'log')
    console.log(`  The logs use UTC, where that is ${clock(startedAt, 'UTC')} to ${clock(endedAt, 'UTC')}`)
  console.log()
  const began = performance.now()
  const ready = await ask('Press Enter as soon as you know the cause ', TIME_LIMIT_MS)
  const durationMs = Math.min(performance.now() - began, TIME_LIMIT_MS)
  if (ready === null) console.log('\nTime is up. Answer with what you have so far.')

  const solution = solutionOf(incident)
  const culprit = 'change' in solution ? solution.change : undefined
  const service = await choose('Where is the cause?', SERVICE_CHOICES)
  const patch = await choose('Which deploy caused it?', [
    ...deploys.map((deploy) => ({
      label: `${clock(deploy.at)} ${deploy.service} ${deploy.version}`,
      value: deploy.patch as string | undefined,
    })),
    { label: 'Not caused by a deploy', value: undefined },
  ])
  const answer: Answer = {
    incident,
    tool,
    durationMs,
    timedOut: ready === null,
    serviceCorrect: service === (culprit?.service ?? 'external'),
    deployCorrect: patch === culprit?.patch,
    cause: (await ask('\nExplain the cause in one or two sentences, in any language: ')) ?? '',
    causeCorrect: null,
    ease: await askNumber('How easy was it to find? 1 very hard, 7 very easy', 1, 7),
    confidence: await askNumber('How sure are you? 1 a guess, 7 very sure', 1, 7),
  }
  return answer
}

const organization = await postgres.query.organization.findFirst({ orderBy: { createdAt: 'asc' } })
if (!organization) throw new Error(`Open ${values.web}, create the first account, then run this again`)
await rm(directory, { recursive: true, force: true })
console.log('Preparing the data, up to two minutes')
const label = `P${participant}`
const [practiceLog, practiceVitthas, ...tasks] = await Promise.all([
  prepare({ ...PRACTICE, tool: 'log' }, `${label} practice log`, organization.id),
  prepare({ ...PRACTICE, tool: 'vitthas' }, `${label} practice`, organization.id),
  ...assignmentsOf(participant).map((task, i) => prepare(task, `${label} task ${i + 1}`, organization.id)),
])

console.log(`\nTeach the tools with this incident first, without the clock: ${PRACTICE.symptom}`)
console.log(`  log: ${practiceLog!.materials}`)
console.log(`  Vitthas: ${practiceVitthas!.materials}\n`)
const startedAt = new Date().toISOString()
const backendYears = await askNumber('Years of backend work', 0, 50)
const usedTracing = await askYesNo('Have you used a tracing tool such as Sentry, Datadog or Jaeger?')

const answers: Answer[] = []
for (const [i, task] of tasks.entries()) answers.push(await run(task, `Task ${i + 1} of ${tasks.length}`))

await saveSession({
  participant,
  startedAt,
  backendYears,
  usedTracing,
  answers,
  preferred: await choose('Which would you use for a real problem?', [
    { label: 'log', value: 'log' as const },
    { label: 'Vitthas', value: 'vitthas' as const },
  ]),
  comment: (await ask('Any comments: ')) ?? '',
})
console.log(`\nSaved the results of participant ${participant}`)
closeTerminal()
await postgres.close()
