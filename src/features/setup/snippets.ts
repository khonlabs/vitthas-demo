import type { Framework } from '~/schemas'

type Snippet = { install: string; file: string; code: (service: string) => string }

/** เฟรมเวิร์กที่รันบน Cloudflare Workers ได้ ซึ่งไม่มี process ค้างไว้ส่งข้อมูลเป็นชุด */
export const WORKERS_SNIPPETS: Partial<Record<Framework, Snippet>> = {
  hono: {
    install: 'npm install @vitthas/hono',
    file: 'src/index.ts',
    code: (service) => `import { Hono } from 'hono'
import { vitthas } from '@vitthas/hono/workers'

const app = new Hono()

// อ่าน VITTHAS_ENDPOINT และ VITTHAS_API_KEY จาก env ของ Worker
app.use(vitthas({ service: '${service}' }))

export default app`,
  },
  fastapi: {
    install: 'uv add "vitthas[fastapi]"',
    file: 'src/main.py',
    code: (service) => `from fastapi import FastAPI
from vitthas.workers import VitthasMiddleware

app = FastAPI()

# อ่าน VITTHAS_ENDPOINT และ VITTHAS_API_KEY จาก env ของ Worker
app.add_middleware(VitthasMiddleware, service="${service}")`,
  },
}

/** โค้ดติดตั้งที่ตั้งใจให้เป็น เขียนตามธรรมเนียมของแต่ละเฟรมเวิร์ก */
export const SNIPPETS: Record<Framework, Snippet> = {
  nestjs: {
    install: 'npm install @vitthas/nestjs',
    file: 'src/app.module.ts',
    code: (service) => `import { Module } from '@nestjs/common'
import { VitthasModule } from '@vitthas/nestjs'

@Module({
  imports: [
    VitthasModule.forRoot({
      service: '${service}',
      endpoint: 'http://localhost:4318',
      apiKey: process.env.VITTHAS_API_KEY,
    }),
  ],
})
export class AppModule {}`,
  },
  express: {
    install: 'npm install @vitthas/express',
    file: 'src/app.ts',
    code: (service) => `import express from 'express'
import { vitthas } from '@vitthas/express'

const app = express()

vitthas(app, {
  service: '${service}',
  endpoint: 'http://localhost:4318',
  apiKey: process.env.VITTHAS_API_KEY,
})`,
  },
  fastify: {
    install: 'npm install @vitthas/fastify',
    file: 'src/app.ts',
    code: (service) => `import Fastify from 'fastify'
import vitthas from '@vitthas/fastify'

const app = Fastify()

await app.register(vitthas, {
  service: '${service}',
  endpoint: 'http://localhost:4318',
  apiKey: process.env.VITTHAS_API_KEY,
})`,
  },
  hono: {
    install: 'bun add @vitthas/hono',
    file: 'src/index.ts',
    code: (service) => `import { Hono } from 'hono'
import { vitthas } from '@vitthas/hono'

const app = new Hono()

app.use(vitthas({
  service: '${service}',
  endpoint: 'http://localhost:4318',
  apiKey: process.env.VITTHAS_API_KEY,
}))`,
  },
  elysia: {
    install: 'bun add @vitthas/elysia',
    file: 'src/index.ts',
    code: (service) => `import { Elysia } from 'elysia'
import { vitthas } from '@vitthas/elysia'

const app = new Elysia()
  .use(vitthas({
    service: '${service}',
    endpoint: 'http://localhost:4318',
    apiKey: process.env.VITTHAS_API_KEY,
  }))
  .listen(3000)`,
  },
  gin: {
    install: 'go get github.com/vitthas/vitthas-go/gin',
    file: 'main.go',
    code: (service) => `import (
	"os"

	"github.com/gin-gonic/gin"
	vitthas "github.com/vitthas/vitthas-go/gin"
)

func main() {
	r := gin.New()
	vitthas.Instrument(r, vitthas.Config{
		Service:  "${service}",
		Endpoint: "http://localhost:4318",
		APIKey:   os.Getenv("VITTHAS_API_KEY"),
	})
	r.Run(":8080")
}`,
  },
  fiber: {
    install: 'go get github.com/vitthas/vitthas-go/fiber',
    file: 'main.go',
    code: (service) => `import (
	"os"

	"github.com/gofiber/fiber/v3"
	vitthas "github.com/vitthas/vitthas-go/fiber"
)

func main() {
	app := fiber.New()
	vitthas.Instrument(app, vitthas.Config{
		Service:  "${service}",
		Endpoint: "http://localhost:4318",
		APIKey:   os.Getenv("VITTHAS_API_KEY"),
	})
	app.Listen(":3000")
}`,
  },
  laravel: {
    install: 'composer require vitthas/laravel',
    file: '.env',
    code: (service) => `# Service provider ถูกค้นพบอัตโนมัติ ไม่ต้องแก้โค้ด
VITTHAS_SERVICE="${service}"
VITTHAS_ENDPOINT="http://localhost:4318"
VITTHAS_API_KEY=`,
  },
  spring: {
    install: 'implementation("io.vitthas:vitthas-spring-boot-starter")',
    file: 'src/main/resources/application.yml',
    code: (service) => `# Auto-configuration ทำงานเองเมื่อมี starter อยู่ใน classpath
vitthas:
  service: "${service}"
  endpoint: "http://localhost:4318"
  api-key: "\${VITTHAS_API_KEY}"`,
  },
  koa: {
    install: 'npm install @vitthas/koa',
    file: 'src/app.js',
    code: (service) => `import Koa from 'koa'
import { vitthas } from '@vitthas/koa'

const app = new Koa()

vitthas(app, {
  service: '${service}',
  endpoint: 'http://localhost:4318',
  apiKey: process.env.VITTHAS_API_KEY,
})`,
  },
  hapi: {
    install: 'npm install @vitthas/hapi',
    file: 'src/server.js',
    code: (service) => `import Hapi from '@hapi/hapi'
import { vitthas } from '@vitthas/hapi'

const server = Hapi.server({ port: 3000 })

await server.register(vitthas({
  service: '${service}',
  endpoint: 'http://localhost:4318',
  apiKey: process.env.VITTHAS_API_KEY,
}))
await server.start()`,
  },
  h3: {
    install: 'npm install @vitthas/h3',
    file: 'src/server.ts',
    code: (service) => `import { H3 } from 'h3'
import { vitthas } from '@vitthas/h3'

const app = new H3({
  plugins: [
    vitthas({
      service: '${service}',
      endpoint: 'http://localhost:4318',
      apiKey: process.env.VITTHAS_API_KEY,
    }),
  ],
})`,
  },
  adonisjs: {
    install: `npm install @vitthas/adonisjs
node ace configure @vitthas/adonisjs`,
    file: 'config/vitthas.ts',
    code: (service) => `import env from '#start/env'
import { defineConfig } from '@vitthas/adonisjs'

export default defineConfig({
  service: '${service}',
  endpoint: 'http://localhost:4318',
  apiKey: env.get('VITTHAS_API_KEY'),
})`,
  },
  fastapi: {
    install: 'pip install "vitthas[fastapi]"',
    file: 'app/main.py',
    code: (service) => `import os

import vitthas
from fastapi import FastAPI

app = FastAPI()

vitthas.init(
    app,
    service="${service}",
    endpoint="http://localhost:4318",
    api_key=os.environ["VITTHAS_API_KEY"],
)`,
  },
  flask: {
    install: 'pip install "vitthas[flask]"',
    file: 'app.py',
    code: (service) => `import os

import vitthas
from flask import Flask

app = Flask(__name__)

vitthas.init(
    app,
    service="${service}",
    endpoint="http://localhost:4318",
    api_key=os.environ["VITTHAS_API_KEY"],
)`,
  },
  starlette: {
    install: 'pip install "vitthas[starlette]"',
    file: 'app/main.py',
    code: (service) => `import os

import vitthas
from starlette.applications import Starlette

app = Starlette()

vitthas.init(
    app,
    service="${service}",
    endpoint="http://localhost:4318",
    api_key=os.environ["VITTHAS_API_KEY"],
)`,
  },
  blacksheep: {
    install: 'pip install "vitthas[blacksheep]"',
    file: 'app/main.py',
    code: (service) => `import os

import vitthas
from blacksheep import Application

app = Application()

vitthas.init(
    app,
    service="${service}",
    endpoint="http://localhost:4318",
    api_key=os.environ["VITTHAS_API_KEY"],
)`,
  },
  'django-rest': {
    install: 'pip install "vitthas[django]"',
    file: 'settings.py',
    code: (service) => `import os

import vitthas

# วางไว้ท้ายไฟล์ หลังประกาศ MIDDLEWARE
vitthas.init(
    service="${service}",
    endpoint="http://localhost:4318",
    api_key=os.environ["VITTHAS_API_KEY"],
)`,
  },
  'django-ninja': {
    install: 'pip install "vitthas[django]"',
    file: 'settings.py',
    code: (service) => `import os

import vitthas

# วางไว้ท้ายไฟล์ หลังประกาศ MIDDLEWARE
vitthas.init(
    service="${service}",
    endpoint="http://localhost:4318",
    api_key=os.environ["VITTHAS_API_KEY"],
)`,
  },
  litestar: {
    install: 'pip install "vitthas[litestar]"',
    file: 'app/main.py',
    code: (service) => `import os

from litestar import Litestar
from vitthas.litestar import VitthasPlugin

vitthas = VitthasPlugin(
    service="${service}",
    endpoint="http://localhost:4318",
    api_key=os.environ["VITTHAS_API_KEY"],
)

app = Litestar(route_handlers=[], plugins=[vitthas])`,
  },
  echo: {
    install: 'go get github.com/vitthas/vitthas-go/echo',
    file: 'main.go',
    code: (service) => `import (
	"os"

	"github.com/labstack/echo/v5"
	vitthas "github.com/vitthas/vitthas-go/echo"
)

func main() {
	e := echo.New()
	vitthas.Instrument(e, vitthas.Config{
		Service:  "${service}",
		Endpoint: "http://localhost:4318",
		APIKey:   os.Getenv("VITTHAS_API_KEY"),
	})
	e.Start(":8080")
}`,
  },
  chi: {
    install: 'go get github.com/vitthas/vitthas-go/chi',
    file: 'main.go',
    code: (service) => `import (
	"net/http"
	"os"

	"github.com/go-chi/chi/v5"
	vitthas "github.com/vitthas/vitthas-go/chi"
)

func main() {
	r := chi.NewRouter()
	vitthas.Instrument(r, vitthas.Config{
		Service:  "${service}",
		Endpoint: "http://localhost:4318",
		APIKey:   os.Getenv("VITTHAS_API_KEY"),
	})
	http.ListenAndServe(":8080", r)
}`,
  },
  aspnet: {
    install: 'dotnet add package Vitthas.AspNetCore',
    file: 'Program.cs',
    code: (service) => `using Vitthas;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddVitthas(options =>
{
    options.Service = "${service}";
    options.Endpoint = "http://localhost:4318";
    options.ApiKey = builder.Configuration["Vitthas:ApiKey"];
});

var app = builder.Build();`,
  },
}
