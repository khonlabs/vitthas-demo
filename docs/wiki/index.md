# Vitthas wiki

The project's memory, for people and LLMs. Read this page first, then open only the pages your work needs. The rules for keeping it up to date are in [AGENTS.md](../../AGENTS.md).

## Start here

- [Product overview](overview.md): what it does, for whom, and where each goal lives in the system
- [Plan](plan.md): what is done, what is left, and what depends on what
- [Local development](development.md): run the system, add simulated data, write tests

## Design

- [UML and ER design documents](../design/README.md): the source of chapter 3 and its diagrams
- [Contracts between parts](contracts.md): the agreements that let several people work at once
- [Screens and writing](ui.md): page structure, the states every part needs, and the words we use
- [First run](onboarding.md): what new and invited users see, the sample data, and rules that keep it easy
- [Tail-based sampling and the receiver](sampling.md): which traces are kept, how the receiver survives failures, and load test results
- [Error grouping](error-grouping.md): fingerprint rules, measured accuracy, and reopening issues
- [Evaluation](evaluation.md): SDK overhead, what one receiver can take, detection on real apps, and the study against logs
- [Issue detection](detection.md): comparing before and after a deploy, the threshold of each detector, and measured accuracy
- [Alerts](alerts.md): rule thresholds, trying a rule on past data, retries, and webhook formats
- [AI explanations](explanations.md): what is sent to the AI, how we check that nothing is made up, and measured accuracy
- [Framework adapters](adapters.md): shared attributes, the Elysia, NestJS and Hono SDKs, and how to add a framework

## Running it for real

- [README](../../README.md): the guide to self-hosting, from the first command to backups
- [Operate](operations.md): what is behind that guide, plus AI, members, alerts and troubleshooting
- [Stack notes](stack-notes.md): library behavior that has cost us time

## Decisions

- [0001 Use Bun workspaces only](decisions/0001-bun-workspaces.md)
- [0002 One image, three processes](decisions/0002-one-image-three-processes.md)
- [0003 Receive OTLP directly, without requiring a Collector](decisions/0003-otlp-without-collector.md)
- [0004 Count every request, keep only selected spans](decisions/0004-count-every-request.md)
- [0005 ClickHouse table design](decisions/0005-clickhouse-schema.md)
- [0006 Elysia runs inside TanStack Start](decisions/0006-elysia-inside-start.md)
- [0007 The first person to open it is the owner](decisions/0007-first-run-owner.md)
- [0008 No object storage yet](decisions/0008-no-object-storage-yet.md)
- [0009 Pin release candidate versions](decisions/0009-pin-release-candidates.md)
- [0010 Group errors by where they happen](decisions/0010-group-errors-by-place.md)
- [0011 Wait for a trace by evidence of what is missing](decisions/0011-wait-by-evidence.md)
- [0012 Hold data until it is written](decisions/0012-hold-until-written.md)
- [0013 Compare before and after a deploy with confidence intervals](decisions/0013-compare-deploys-with-confidence.md)
- [0014 The trace receiver serves the SDK itself](decisions/0014-serve-sdk-from-ingest.md)
- [0015 Deliver alerts at least once with a fixed ID](decisions/0015-deliver-alerts-at-least-once.md)
- [0016 Organizations decide who sees what](decisions/0016-organizations-own-projects.md)
- [0017 Check AI answers against the evidence in code](decisions/0017-verify-ai-against-evidence.md)
- [0018 Organizations bring their own AI key](decisions/0018-organizations-bring-their-own-ai-key.md)
- [0019 Publish one compose file that names its own version](decisions/0019-publish-one-compose-file.md)
- [0020 Keep every published SDK file](decisions/0020-keep-every-sdk-file.md)
- [0021 Hide health checks when reading, never drop them](decisions/0021-hide-health-checks-when-reading.md)
- [0022 Queued work continues the trace, but is measured apart](decisions/0022-link-queued-work-but-measure-it-apart.md)
- [0023 Wrap the functions of an Elysia app instead of using `.trace()`](decisions/0023-wrap-elysia-instead-of-trace.md)
- [0024 Blame a deploy only for what changed at that moment](decisions/0024-blame-only-what-changed-with-the-deploy.md)
- [0025 Make the version from the code when there is no commit](decisions/0025-version-from-the-code.md)

## History and sources

- [Log](log.md): what happened, in order
- [Course and thesis requirements](course.md): what the advisors ask for and where the proof is
- [Raw sources](../sources/README.md): the original brief and instructions
