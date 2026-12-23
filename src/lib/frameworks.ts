import type { Framework, Layer, Project } from '~/schemas'

export type Language = 'TypeScript' | 'Go' | 'PHP' | 'Java'

export const FRAMEWORKS: Record<Framework, { label: string; language: Language }> = {
  nestjs: { label: 'NestJS', language: 'TypeScript' },
  express: { label: 'Express', language: 'TypeScript' },
  fastify: { label: 'Fastify', language: 'TypeScript' },
  hono: { label: 'Hono', language: 'TypeScript' },
  elysia: { label: 'Elysia', language: 'TypeScript' },
  gin: { label: 'Gin', language: 'Go' },
  fiber: { label: 'Fiber', language: 'Go' },
  laravel: { label: 'Laravel', language: 'PHP' },
  spring: { label: 'Spring Boot', language: 'Java' },
}

/** เฟรมเวิร์กที่โปรเจกต์ใช้ ไม่ซ้ำกัน */
export const frameworksOf = (project: Project) =>
  [...new Set(project.services.map((s) => FRAMEWORKS[s.framework].label))].join(', ')

/** ขั้นตอนที่ adapter ดักจับ interceptor ส่งออกเป็นชั้น middleware เพราะครอบคำขอเหมือนกัน */
export type Stage = Exclude<Layer, 'external'> | 'interceptor'

/** ชื่อที่แต่ละเฟรมเวิร์กใช้เรียกขั้นตอนของตัวเอง adapter แปลงทั้งหมดมาเป็นชั้นชุดเดียวกัน */
export const NATIVE: Record<Framework, Record<Stage, string> & { http: string }> = {
  express: {
    request: 'HTTP request',
    middleware: 'middleware',
    interceptor: 'middleware',
    guard: 'auth middleware',
    pipe: 'body parser',
    handler: 'route handler',
    provider: 'service function',
    db: 'pg client',
    http: 'undici',
  },
  fastify: {
    request: 'HTTP request',
    middleware: 'onRequest hook',
    interceptor: 'onSend hook',
    guard: 'preHandler hook',
    pipe: 'schema validation',
    handler: 'route handler',
    provider: 'service function',
    db: 'pg client',
    http: 'undici',
  },
  nestjs: {
    request: 'HTTP request',
    middleware: 'middleware',
    interceptor: 'interceptor',
    guard: 'guard',
    pipe: 'pipe',
    handler: 'controller method',
    provider: '@Injectable provider',
    db: 'TypeORM',
    http: 'HttpService',
  },
  hono: {
    request: 'HTTP request',
    middleware: 'middleware',
    interceptor: 'middleware',
    guard: 'jwt() middleware',
    pipe: 'zValidator',
    handler: 'route handler',
    provider: 'service function',
    db: 'ioredis',
    http: 'fetch',
  },
  elysia: {
    request: 'HTTP request',
    middleware: 'onRequest hook',
    interceptor: 'derive',
    guard: 'beforeHandle',
    pipe: 't.Object schema',
    handler: 'route handler',
    provider: 'service function',
    db: 'Drizzle',
    http: 'Eden Treaty',
  },
  gin: {
    request: 'HTTP request',
    middleware: 'gin.HandlerFunc',
    interceptor: 'gin.HandlerFunc',
    guard: 'auth HandlerFunc',
    pipe: 'ShouldBindJSON',
    handler: 'handler func',
    provider: 'service method',
    db: 'pgx',
    http: 'net/http client',
  },
  fiber: {
    request: 'HTTP request',
    middleware: 'fiber middleware',
    interceptor: 'fiber middleware',
    guard: 'keyauth middleware',
    pipe: 'c.Bind()',
    handler: 'handler func',
    provider: 'service method',
    db: 'GORM',
    http: 'fasthttp client',
  },
  laravel: {
    request: 'HTTP request',
    middleware: 'middleware',
    interceptor: 'middleware',
    guard: 'auth middleware',
    pipe: 'FormRequest',
    handler: 'controller action',
    provider: 'service class',
    db: 'Eloquent',
    http: 'Http facade',
  },
  spring: {
    request: 'HTTP request',
    middleware: 'servlet Filter',
    interceptor: 'HandlerInterceptor',
    guard: 'Spring Security filter',
    pipe: '@Valid @RequestBody',
    handler: '@RestController method',
    provider: '@Service bean',
    db: 'Spring Data JPA',
    http: 'RestClient',
  },
}
