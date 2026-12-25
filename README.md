# Vitthas

Find out why your backend broke. Vitthas receives OpenTelemetry traces and shows which step of your framework took the time, which errors keep coming back, and which deploy made things worse. It runs on your own machine.

> In development. The [plan](docs/wiki/plan.md) lists what works today and what is left.

## Get started

You need [Docker](https://docs.docker.com/get-docker/). There is nothing to clone or build.

```sh
mkdir vitthas
cd vitthas
curl -fLO https://github.com/khonlabs/vitthas-demo/releases/latest/download/docker-compose.yml
docker compose up -d
```

Open <http://localhost:3000>, create your account, name a project and follow the page. Elysia and NestJS have an SDK that shows every step of the framework. Any other app that already uses OpenTelemetry only needs a new endpoint and an API key.

To update, run the last two commands again in the same folder. Your data stays. Ports, HTTPS and backups are covered in [Install and operate](docs/wiki/operations.md).

## Develop

You need [Bun](https://bun.com) 1.5 and Docker.

```sh
bun install
bun run dev     # http://localhost:3000
bun run seed    # in another terminal, after creating the first account: adds 3 sample projects
```

To run the whole system from source, use `docker compose up -d` inside the clone. It builds the image from your code.

| Read more | |
| --- | --- |
| [Wiki](docs/wiki/index.md) | Everything the project knows. Start here |
| [Design documents](docs/design/README.md) | UML, ER diagram and architecture |
| [AGENTS.md](AGENTS.md) | Commands, structure and coding principles, for people and LLMs |
