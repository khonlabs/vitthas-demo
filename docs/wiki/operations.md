# Operate

The [README](../../README.md) is the guide for people who host Vitthas: install, settings, HTTPS, updates, backups and common problems. This page has the details behind it. Change a step there, not here, and run its commands in an empty folder before you merge.

## What an installation is

- `docker-compose.yml` is the whole installation. It names the exact version of the image it needs, and Docker pulls that image from [GitHub Container Registry](https://github.com/khonlabs/vitthas-demo/pkgs/container/vitthas-demo). Inside a clone of the repository, `docker compose up -d` builds the source code instead. See [ADR 0019](decisions/0019-publish-one-compose-file.md).
- It needs Docker Engine 25 and Docker Compose 2.24.4, or newer.
- The web app is on port 4319 of the machine, next to 4318, the standard port for OpenTelemetry. It is not on 3000, because the backends people trace, Grafana, and hosting panels such as Dokploy often use that port already. Inside the container it is still 3000, and so is `bun run dev`.
- Accounts, projects, traces and the secret live in Docker volumes, so an update keeps them.
- Users keep their own changes in `.env` and `docker-compose.override.yml`. An update touches neither.

## Settings

[.env.example](../../.env.example) is the only list of settings. `bun run docs:check` fails when it differs from the variables in `docker-compose.yml`. Every release has a copy called `env.example`, because GitHub renames files that start with a dot.

## Update

`migrate` upgrades the databases before any other service starts. Migrations only go forward. To install a specific version, download the file from its [release](https://github.com/khonlabs/vitthas-demo/releases). `docker compose images web` shows the version you run.

An installation made before version 0.1.0 used PostgreSQL 18, and PostgreSQL 19 cannot open its data. Delete the old data with `docker compose down --volumes`, then start again. This removes every account, project and trace.

## AI

Everything else works without it. To let AI explain the cause of an issue, an owner of the organization opens **Settings > AI**, chooses a provider and pastes an API key. Each organization connects its own, and nothing about AI goes in `.env`. The system makes a real call before it saves. [AI explanations](explanations.md) lists what is sent out.

- **Claude Opus 5.6**, the default, works only for accounts that let Anthropic keep data for 30 days. Accounts with zero retention use `claude-opus-5-5` instead.
- **A model you run yourself**: if Ollama runs on the same machine, use the address `http://host.docker.internal:11434/v1`. On Linux, start Ollama with `OLLAMA_HOST=0.0.0.0` and block port 11434 from the internet.
- Existing explanations stay readable after you disconnect the provider.

## HTTPS with another proxy

The README sets up Caddy, and hosting panels. Any other reverse proxy works if it does this:

- Send one domain to `web` on container port 3000, and another to `ingest` on container port 4318
- Pass the original `Host` header through
- Allow request bodies of 16 MB on the domain of `ingest`

Then set `PUBLIC_URL` and `PUBLIC_INGEST_URL`. With `https://` in `PUBLIC_URL`, the session cookie is only sent over HTTPS, so signing in at the plain address stops working.

Docker publishes ports past firewalls such as `ufw`. If the proxy runs on the same machine outside Docker, this `docker-compose.override.yml` keeps both ports off the network.

```yaml
services:
  web:
    ports: !override ["127.0.0.1:4319:3000"]
  ingest:
    ports: !override ["127.0.0.1:4318:4318"]
```

## Organizations and members

The owner of an organization adds an email at **Settings > Members**, then copies the link and sends it to that person. The link starts with the address the owner has open, so open the page with an IP address or a domain the other person can reach, not `localhost`.

Forgotten password: the administrator creates a reset link on the members page. An administrator who forgot their own password runs this on the machine where the system is installed.

```sh
docker compose exec web bun apps/web/dist/reset-password.js you@example.com
```

## Alerts

Webhooks work right away. Paste a Slack, Discord or Google Chat URL into a rule. Messages link back to the system once `PUBLIC_URL` is set.

For email, the administrator first sets up an SMTP server at **Settings > Email**.

- Port 465 encrypts from the start. Other ports switch to encryption after connecting (STARTTLS). Most providers use 587.
- Gmail needs two-step verification and an app password.
- Many cloud providers block outgoing port 25.

A webhook receiver of your own gets this request.

```http
POST /hook
content-type: application/json
webhook-id: 01a2ae5b-ad4d-71a5-b06e-6f2da6919a08

{
  "text": "Slow product page: p95 above 300 ms\n...",
  "url": "https://vitthas.example.com/routes?project=shop&sort=p95",
  "event": "firing",
  "test": false,
  "project": { "slug": "shop", "name": "Shop" },
  "rule": { "name": "Slow product page", "metric": "p95", "routeId": null, "route": null, "threshold": 300, "windowMinutes": 15 },
  "incident": { "start": 1798221480000, "end": null, "peak": 605 },
  "deploys": [{ "service": "orders-api", "version": "v2.14.0", "ts": 1798221000000 }],
  "errors": []
}
```

Answer with a 2xx status within 15 seconds. Otherwise the system sends it again with the same `webhook-id`, so remember the ids you have handled. `event` is `recovered` when the value is back to normal, and `test` is `true` when the request comes from the test button.

## Backups

PostgreSQL has everything that people entered or that Vitthas concluded. The dump works while the system runs. The secret encrypts passwords and API keys inside it. Without the same secret, everyone signs in again, and email and AI must be set up again. The restore starts PostgreSQL alone, because `migrate` would create the tables first and the dump would then fail.

Telemetry lives in the `vitthas_clickhouse` volume, and the README leaves it out because it expires. After a restore, old issues open without their traces.

## Troubleshooting

The README has the problems of a first installation. These come up later. `docker compose logs web ingest worker` prints one JSON object per event.

- An alert does not arrive: the alerts page shows the reason under the target of the rule. If it says the rule cannot be evaluated yet, there were too few requests in that window. A target or mail server on the same machine needs `host.docker.internal` instead of `localhost`.
- `ingest` warns that it cannot write to ClickHouse: the data is still in memory and will be written when ClickHouse returns. Do not restart `ingest` in the meantime.
- `ingest` warns that it is full: ClickHouse was down for long or cannot keep up. Apps get a 503 and retry by themselves. If this happens often while the database is healthy, raise `INGEST_MEMORY_MB`.
- An AI explanation stays at reading the evidence: check `docker compose logs worker`. A model on a CPU takes minutes per issue, and the limit is 10 minutes.
