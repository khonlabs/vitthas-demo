# Install and operate

You need Docker Engine 25 and Docker Compose 2.24, or newer. Docker Desktop includes both. Intel and ARM machines both work.

```sh
mkdir vitthas
cd vitthas
curl -fLO https://github.com/khonlabs/vitthas-demo/releases/latest/download/docker-compose.yml
docker compose up -d
```

Open `http://localhost:3000` and create your account right away. The first person to open it becomes the administrator, so do not expose the port to the internet before this step. Without load, the whole system uses about 300 MB of memory.

In Windows PowerShell, write `curl.exe` instead of `curl`. You can also download the file in a browser.

That one file is the whole installation. It names the exact version of the image it needs, and Docker pulls that image from [GitHub Container Registry](https://github.com/khonlabs/vitthas-demo/pkgs/container/vitthas-demo). Inside a clone of the repository, `docker compose up -d` builds the source code instead. See [ADR 0019](decisions/0019-publish-one-compose-file.md).

## Settings

Everything works without settings. To change one, put it in a `.env` file next to `docker-compose.yml`. Do not edit `docker-compose.yml` itself, because an update replaces it.

| Variable | Default | Use it when |
| --- | --- | --- |
| `WEB_PORT` | `3000` | Another program uses the port of the web app |
| `INGEST_PORT` | `4318` | An existing Collector uses the port of the OTLP receiver |
| `PUBLIC_URL` | none | You run behind HTTPS, or want links in alert messages, such as `https://vitthas.example.com` |
| `PUBLIC_INGEST_URL` | the address of the web app, at `INGEST_PORT` | The OTLP receiver has its own domain. The connect page shows this value |
| `INGEST_MEMORY_MB` | `256` | You want to survive a longer database outage. This is how much data the receiver may hold while it waits for complete traces and for the database |
| `TZ` | `UTC` | You want local time in alert messages, such as `Asia/Bangkok`. The web app always uses the time zone of the person looking at it |
| `RETENTION_DAYS` | `30` | You want to keep requests, spans and errors for a different number of days |
| `METRIC_RETENTION_DAYS` | `90` | You want to keep per-minute statistics for a different number of days |
| `VITTHAS_SECRET` | random, kept in the `data` volume | You manage secrets yourself. Use at least 32 characters. After a change, everyone signs in again, email and AI must be set up again, and unused invite links must be copied again |

Then run `docker compose up -d` again.

## Update

Run the same two commands again in the same folder.

```sh
curl -fLO https://github.com/khonlabs/vitthas-demo/releases/latest/download/docker-compose.yml
docker compose up -d
```

- Accounts, projects, traces and the secret live in Docker volumes, so an update keeps them. `migrate` upgrades the databases before any other service starts.
- [Releases](https://github.com/khonlabs/vitthas-demo/releases) lists every version and what changed. To install a specific one, download the file from that release. `docker compose images web` shows the version you run.
- Migrations only go forward. [Back up](#back-up) first if you may want to return to the older version.

### Start over

An installation made before version 0.1.0 used PostgreSQL 18, and PostgreSQL 19 cannot open its data. Delete the old data, then start again. This removes every account, project and trace.

```sh
docker compose down --volumes
docker compose up -d
```

## AI

Everything else works without it. To let AI explain the cause of an issue, an owner of the organization opens **Settings > AI**, chooses a provider and pastes an API key. Each organization connects its own, and nothing about AI goes in `.env`. The system makes a real call before it saves. [AI explanations](explanations.md) lists what is sent out.

- **Claude Opus 5.6**, the default, works only for accounts that let Anthropic keep data for 30 days. Accounts with zero retention use `claude-opus-5-5` instead.
- **A model you run yourself**: if Ollama runs on the same machine, use the address `http://host.docker.internal:11434/v1`. On Linux, start Ollama with `OLLAMA_HOST=0.0.0.0` and block port 11434 from the internet.
- Existing explanations stay readable after you disconnect the provider.

## HTTPS

Put a reverse proxy in front of ports 3000 and 4318, on two domains or on two ports. Pass the original `Host` header through, then set `PUBLIC_URL` and `PUBLIC_INGEST_URL`.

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

## Back up

Settings and accounts live in PostgreSQL. You can back it up while the system runs.

```sh
docker compose exec -T postgres pg_dump -U vitthas vitthas > vitthas.sql
docker compose exec -T web cat /data/secret > vitthas.secret
```

The second file is the secret that encrypts passwords and API keys inside the database. Skip it if you set `VITTHAS_SECRET` yourself. To restore on another machine, put its content in `.env` as `VITTHAS_SECRET`. Telemetry lives in the `vitthas_clickhouse` volume.

## Troubleshooting

- `docker compose ps -a` shows which service has a problem. `migrate` must end with `Exited (0)`.
- `docker compose logs web ingest worker` prints one JSON object per event.
- The image cannot be pulled: a company network may block `ghcr.io`. The databases come from Docker Hub, so `docker.io` must be reachable too.
- An alert does not arrive: the alerts page shows the reason under the target of the rule. If it says the rule cannot be evaluated yet, there were too few requests in that window. A target or mail server on the same machine needs `host.docker.internal` instead of `localhost`.
- `ingest` warns that it cannot write to ClickHouse: the data is still in memory and will be written when ClickHouse returns. Do not restart `ingest` in the meantime.
- `ingest` warns that it is full: ClickHouse was down for long or cannot keep up. Apps get a 503 and retry by themselves. If this happens often while the database is healthy, raise `INGEST_MEMORY_MB`.
- An AI explanation stays at reading the evidence: check `docker compose logs worker`. A model on a CPU takes minutes per issue, and the limit is 10 minutes.
- The app sends traces but nothing appears: a 401 from `ingest` means the API key is wrong or revoked. An app that runs in Docker needs `host.docker.internal` instead of `localhost`.
