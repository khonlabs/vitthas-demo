# Vitthas

Find out why your backend broke. Vitthas receives OpenTelemetry traces and shows which step of your framework took the time, which errors keep coming back, and which deploy made things worse. You host it yourself, so your data stays on your machine.

![The overview says that POST /orders fails 16% of requests and GET /orders is 6.2 times slower since the last deploy. Below it, a map shows which service calls which and where the issues are](docs/images/overview.png)

- **Every step has a name from your code**: middleware, guards, pipes, handlers, services, queries and calls to other services
- **Problems are found for you** and tied to the deploy that started them: new errors, slower routes, repeated queries
- **Alerts** go to Slack, Discord, Google Chat, your own webhook or email
- **AI can explain an issue** if you connect a provider or your own model. Every claim links to its evidence

> This is a demo in development. The [plan](docs/wiki/plan.md) lists what works today and what is left.

## Install

You need [Docker](https://docs.docker.com/get-docker/) 25 or later, with Compose 2.24.4 or later, on Linux, macOS or Windows. Intel and ARM both work. There is nothing to clone or build. The images take about 1.6 GB of disk, and the system uses about 300 MB of memory while it is idle.

```sh
mkdir vitthas
cd vitthas
curl -fLO https://github.com/khonlabs/vitthas-demo/releases/latest/download/docker-compose.yml
docker compose up -d
```

In Windows PowerShell, write `curl.exe` instead of `curl`.

Open <http://localhost:4319>. On a server, use its address instead of `localhost`.

1. **Create your account right away.** The first person to open the page becomes the administrator.
2. **Name a project**, or press **Try the sample data** to look around first. The sample is a shop with a deploy that went wrong.
3. **Connect your app** with the steps on the page.

## Connect your app

The page writes the code for you, with the address and API key already filled in.

![The connect page with an .env file, the command that installs the SDK, and the code to add](docs/images/connect.png)

| Your app | What you do |
| --- | --- |
| Elysia 1 | Install the SDK and add `.use(vitthas())` before your first route |
| NestJS 11 or 12 | Install the SDK and add `VitthasModule.forRoot()` to your root module |
| Hono 4 or 5 | Install the SDK and make your app with `vitthas(new Hono())` |
| Express, Koa, hapi | Install OpenTelemetry and start your app with one more flag. No code changes |
| Any other language | Point its OpenTelemetry SDK at the address on the page, with your key in the `x-vitthas-key` header |

Call your API once, and the page opens your first trace.

![A trace of a failed request, with every middleware, guard, pipe and service on a timeline and the line of code that threw the error](docs/images/trace.png)

If your app runs in Docker on the same machine, `localhost` means its own container. Use `host.docker.internal` in the address, and on Linux also add `extra_hosts: ["host.docker.internal:host-gateway"]` to your app's service.

## Change a setting

Everything works without settings. [.env.example](.env.example) lists all of them with their defaults, such as ports and how many days to keep data. Put the ones you need in a file called `.env` next to `docker-compose.yml`, then run `docker compose up -d` again.

```sh
WEB_PORT=8080
RETENTION_DAYS=14
```

Do not edit `docker-compose.yml`, because an update replaces it. AI, email, alerts and members are set up in the web app. See [Operate](docs/wiki/operations.md).

## Use your own domain with HTTPS

Point two domain names at your server: one for the web app, and one that your apps send traces to. Here they are `vitthas.example.com` and `ingest.example.com`.

### On a server of your own

Open ports 80 and 443, then put the domains in `.env`.

```sh
PUBLIC_URL=https://vitthas.example.com
PUBLIC_INGEST_URL=https://ingest.example.com
```

Save this as `docker-compose.override.yml` in the same folder. It adds [Caddy](https://caddyserver.com), which gets and renews the certificates. There is nothing to change in it.

```yaml
services:
  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    ports: ["80:80", "443:443"]
    environment:
      PUBLIC_URL: ${PUBLIC_URL:?Set it in .env}
      PUBLIC_INGEST_URL: ${PUBLIC_INGEST_URL:?Set it in .env}
    volumes: ["caddy:/data"]
    configs: [{ source: caddy, target: /etc/caddy/Caddyfile }]
  # Close the ports without HTTPS, so Caddy is the only way in
  web:
    ports: !reset []
  ingest:
    ports: !reset []

configs:
  caddy:
    content: |
      {$$PUBLIC_URL} {
        reverse_proxy web:3000
      }
      {$$PUBLIC_INGEST_URL} {
        reverse_proxy ingest:4318
      }

volumes:
  caddy:
```

Run `docker compose up -d` and open `https://vitthas.example.com`. To use Nginx or another proxy you already have, see [HTTPS with another proxy](docs/wiki/operations.md#https-with-another-proxy).

### On Dokploy, Coolify or another panel

The panel already has a proxy, so you only tell it where to send each domain.

1. Create a Docker Compose service and paste the [docker-compose.yml of the latest release](https://github.com/khonlabs/vitthas-demo/releases/latest/download/docker-compose.yml).
2. Add `PUBLIC_URL` and `PUBLIC_INGEST_URL` to its environment variables, as above.
3. Add both domains with HTTPS. In Coolify, the container port goes at the end of the domain, such as `https://vitthas.example.com:3000`.

   | Domain | Service | Container port |
   | --- | --- | --- |
   | `vitthas.example.com` | `web` | `3000` |
   | `ingest.example.com` | `ingest` | `4318` |

4. Deploy, then open your domain and create your account right away.

The web app also listens on port 4319 of the server, and the trace receiver on 4318. To make the domains the only way in, delete the two `ports:` lines before you deploy. To update, paste the file of the new release over the old one.

If the panel deploys from this repository instead of a pasted file, it runs the image tagged `latest`, and a new deploy does not download it again by itself. In Dokploy, turn on **Pull latest images on deploy** in the settings of the service.

## Update

Run the same two commands again in the same folder. Your accounts, projects and traces stay.

```sh
curl -fLO https://github.com/khonlabs/vitthas-demo/releases/latest/download/docker-compose.yml
docker compose up -d
```

Apps that send traces need no change, and keep the SDK version they have. To move an app to a newer SDK, run the install command on the **Connect** page again.

[Releases](https://github.com/khonlabs/vitthas-demo/releases) lists what changed. An update cannot be undone, so make a backup first if you may want to go back.

## Back up and restore

You can do this while the system runs. On Windows, use Git Bash or WSL, because PowerShell can damage the files.

```sh
docker compose exec -T postgres pg_dump -U vitthas vitthas > vitthas.sql
docker compose exec -T web cat /data/secret > vitthas.secret
```

`vitthas.sql` has your accounts, projects, issues and settings. `vitthas.secret` unlocks the passwords and API keys inside it, so keep both and keep them private. Traces are not in the backup, because they expire anyway.

To restore, put both files in an empty folder on the new machine and run this there.

```sh
curl -fLO https://github.com/khonlabs/vitthas-demo/releases/latest/download/docker-compose.yml
echo "VITTHAS_SECRET=$(cat vitthas.secret)" >> .env
docker compose up -d --wait postgres
docker compose exec -T postgres psql -q -U vitthas vitthas < vitthas.sql
docker compose up -d
```

## Remove

`docker compose down` stops the system and keeps your data. `docker compose down --volumes` also deletes every account, project and trace.

## When something is wrong

Start with `docker compose ps -a`. Every service must be up, except `migrate`, which ends with `Exited (0)`. Then read `docker compose logs`.

| What you see | What to do |
| --- | --- |
| `port is already allocated` | Another program uses that port. Set `WEB_PORT` or `INGEST_PORT` in `.env` to a free one |
| The image cannot be pulled | The network must reach both `ghcr.io` and `docker.io` |
| `clickhouse` keeps restarting | Its processor must support [x86-64-v3 or ARMv8.2](https://hub.docker.com/_/clickhouse). Most computers since 2015 do, but a Raspberry Pi 4 does not. In a virtual machine, set the CPU type to `host` |
| The app runs but no trace arrives | Copy the address and key from the **Connect** page again. A 401 means that the key is wrong or revoked |
| Signing in fails behind a proxy | `PUBLIC_URL` must be exactly the address in your browser, with `https://` |
| You forgot your password | Run `docker compose exec web bun apps/web/dist/reset-password.js you@example.com` and open the link it prints |

[Operate](docs/wiki/operations.md#troubleshooting) has more. If you are still stuck, [open an issue](https://github.com/khonlabs/vitthas-demo/issues) with the output of `docker compose logs`.

## Develop

You need [Bun](https://bun.com) 1.5 and Docker.

```sh
bun install
bun run dev     # http://localhost:3000
bun run seed    # in another terminal, after creating the first account: adds 3 sample projects
```

Inside a clone, `docker compose up -d` builds the image from your code instead of pulling it. Read [AGENTS.md](AGENTS.md) for commands and coding principles, the [wiki](docs/wiki/index.md) for everything the project knows, and the [design documents](docs/design/README.md) for UML, the ER diagram and the architecture.

## License

[MIT](LICENSE)
