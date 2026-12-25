# Vitthas

Backend observability for small teams. It receives traces from OpenTelemetry and says why the backend broke. It is a graduation project that has to work for real, and people host it themselves with Docker Compose.

The project's memory is in [docs/wiki](docs/wiki/index.md). **Read `docs/wiki/index.md` before starting any work**, then open only the pages your work needs.

## Language

**The whole system is in English**: the web app, API, alerts, AI answers, logs, code, comments, tests, docs, commits and pull requests. There is no language switch.

Only the conversation with the project owner is in Thai. Their own words stay in Thai where `docs/sources` quotes them, and so do labels made for the thesis.

## Commands

| Command | What it does |
| --- | --- |
| `bun install` | Installs dependencies |
| `bun run dev` | Starts the databases, migrates, then runs web, ingest and worker in watch mode |
| `bun run seed` | Creates 3 sample systems with 24 hours of data (start `dev` and create the first account first) |
| `bun run test` | Tests that don't need a database |
| `bun run test:integration` | Tests with a real PostgreSQL and ClickHouse (run `bun run infra` first) |
| `bun run test:e2e` | Installs from scratch with Docker, then follows the screens in a browser |
| `bun run eval:fingerprint` | Measures how accurate error grouping is. Run it whenever you change `fingerprint.ts`, `message.ts` or `stack.ts` |
| `bun run eval:regressions` | Measures how accurate the before and after comparison is. Run it whenever you change `compare.ts`, `compare-deploy.ts` or `regressions.ts` |
| `bun run eval:explanations` | Measures that AI explanations don't make things up, from recorded answers. Run it whenever you change `packages/ai` |
| `bun run eval:overhead`, `eval:capacity` and `eval:detection`, then `eval:report` | Measures the SDK's overhead, what one receiver takes and detection on real apps, then builds the tables and charts of the thesis. Takes long and needs an idle machine, see [Evaluation](docs/wiki/evaluation.md) |
| `bun check` | Types |
| `bun lint` | Lint. Add `--fix` to fix what can be fixed |
| `bun fmt` | Formats the code. CI runs it with `--check` |
| `bun run docs:check` | The ER diagram matches the schemas, the package diagram matches the dependencies, and no wiki link is broken |
| `bun run db:generate` / `bun run ch:generate` | Creates a PostgreSQL migration / ClickHouse types after a schema change |

## Structure

- `apps/web` is the web app and API (`src/server`), `apps/ingest` receives OTLP, `apps/worker` runs background jobs, `apps/migrate` prepares the databases
- `packages/semantics` has attribute names and layers, `contracts` the Zod schemas of the API, `core` the trace logic without I/O
- `packages/ai` asks a language model about the evidence, then checks that its answer made nothing up
- `packages/sdk` is the core of the SDK that goes into users' apps, and `sdk-elysia`, `sdk-nestjs` and `sdk-hono` are its adapters
- `packages/postgres`, `clickhouse`, `alerts`, `runtime`, `simulator`, `testing`
- `evaluation` has the experiments of chapter 4 and the shop they run on. Nothing imports from it
- [Architecture](docs/design/architecture.md) shows which package and folder may import which, what each must not contain, and where to start when adding a feature

## How we write code

- TypeScript that is clear at first sight. Use what a library offers before writing your own, and don't create an abstraction with a single user
- Fix the cause. Moving or restructuring code is fine when it leaves a better structure. No workarounds
- Data that crosses a process boundary is a Zod schema in `packages/contracts`, in one place, and its type is inferred
- Durations are in milliseconds everywhere. Points in time in the API are epoch ms
- Pages only know `Layer`. No condition on a framework's name in the UI
- The database only stores hashes of API keys, and secrets are encrypted with `createSealer`
- Comments and screen text are plain, short English sentences. Comments say why, when the code can't. No long dashes, and no arrows in place of words
- Tests prove behavior that users or other modules rely on. A test's name is a sentence that states that behavior
- [Screens and writing](docs/wiki/ui.md) has the writing rules and the words we use for things

## Keeping the wiki

The wiki is the job of every LLM that works in this repository. It has three layers.

1. `docs/sources`: raw input, such as the brief and requirements from the advisors. Add to it, but never edit what is there
2. `docs/wiki`: summarized knowledge, always up to date. One topic lives on one page, and other pages link to it
3. This file: the rules for both

Before finishing any work:

- Update the wiki pages whose facts have changed, including the status in the [plan](docs/wiki/plan.md)
- For a decision that is hard to reverse, add an ADR in `docs/wiki/decisions` with the next number. Don't edit an old ADR. Write a new one and change the status of the old one
- When a library doesn't behave as expected, note it in the [stack notes](docs/wiki/stack-notes.md)
- Add one line at the end of the [log](docs/wiki/log.md), then run `bun run docs:check`

Don't write down what can be read from the code in a few seconds, and keep history out of the knowledge pages. History belongs in the log and in git.
