import type { Framework } from '~/schemas'

type Snippet = { install: string; file: string; code: (service: string) => string }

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
}
