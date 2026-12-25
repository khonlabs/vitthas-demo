import 'reflect-metadata'
import { type ArgumentsHost, Catch, type ExceptionFilter, Module } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { AccountsService } from './accounts/accounts.service.js'
import { AccountsController, PartnersController, TransfersController } from './controllers.js'
import { KycClient, RatesClient } from './http/clients.js'
import { TransfersService } from './transfers/transfers.service.js'

@Catch()
class RecordFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const request = host.switchToHttp().getRequest()
    recordError(error, request, `${request.method} ${request.route.path}`)
    host.switchToHttp().getResponse().status(500).end()
  }
}

@Module({
  controllers: [AccountsController, PartnersController, TransfersController],
  providers: [AccountsService, KycClient, RatesClient, TransfersService],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false })
app.useGlobalFilters(new RecordFilter())
await app.listen(0)
ready(app.getHttpServer())
