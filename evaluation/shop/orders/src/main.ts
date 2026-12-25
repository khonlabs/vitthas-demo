import 'reflect-metadata'
import { type ArgumentsHost, Catch, HttpException, Module } from '@nestjs/common'
import { BaseExceptionFilter, HttpAdapterHost, NestFactory } from '@nestjs/core'
import { VitthasModule } from '@vitthas/nestjs'
import type { NextFunction, Request, Response } from 'express'
import { log, REQUEST_ID, withRequestId } from '../../shared/log'
import { CatalogClient } from './catalog.client'
import { OrdersController } from './orders.controller'
import { OrdersService } from './orders.service'
import { PaymentsClient } from './payments.client'

function requestLog(request: Request, response: Response, next: NextFunction) {
  const startedAt = performance.now()
  withRequestId(request.header(REQUEST_ID) || crypto.randomUUID(), () => {
    response.once('finish', () => {
      log.info('request completed', {
        method: request.method,
        path: request.originalUrl,
        status: response.statusCode,
        durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
      })
    })
    next()
  })
}

@Catch()
class ErrorLog extends BaseExceptionFilter {
  override catch(error: unknown, host: ArgumentsHost) {
    if (!(error instanceof HttpException)) {
      log.error('request failed', error, { path: host.switchToHttp().getRequest().originalUrl })
    }
    super.catch(error, host)
  }
}

@Module({
  imports: [VitthasModule.forRoot()],
  controllers: [OrdersController],
  providers: [OrdersService, CatalogClient, PaymentsClient],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false })
app.use(requestLog)
app.useGlobalFilters(new ErrorLog(app.get(HttpAdapterHost).httpAdapter))
await app.listen(Number(process.env.PORT))
log.info('service started', { port: Number(process.env.PORT) })
