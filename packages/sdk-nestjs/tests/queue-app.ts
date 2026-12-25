import 'reflect-metadata'
import { BullModule, InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq'
import { Controller, Get, Inject, Injectable, Module, Param } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { VitthasModule } from '@vitthas/nestjs'
import type { Job, Queue } from 'bullmq'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

@Injectable()
class MailClient {
  async send(to: string) {
    await wait(20)
    if (to === 'nobody') throw new Error('The mailbox does not exist')
  }
}

@Processor('mail')
class MailProcessor extends WorkerHost {
  constructor(@Inject(MailClient) private readonly client: MailClient) {
    super()
  }

  process(job: Job<{ to: string }>) {
    return this.client.send(job.data.to)
  }
}

@Controller('mail')
class MailController {
  constructor(@InjectQueue('mail') private readonly mail: Queue) {}

  @Get('every-second')
  async everySecond() {
    await this.mail.upsertJobScheduler('digest', { every: 1000 }, { name: 'digest', data: { to: 'team' } })
    return { queued: true }
  }

  @Get(':to')
  async welcome(@Param('to') to: string) {
    await this.mail.add('welcome', { to })
    return { queued: true }
  }
}

@Module({
  imports: [
    VitthasModule.forRoot(),
    BullModule.forRoot({ connection: { url: process.env.REDIS_URL }, prefix: process.env.QUEUE_PREFIX }),
    BullModule.registerQueue({ name: 'mail' }),
  ],
  controllers: [MailController],
  providers: [MailClient, MailProcessor],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] })
await app.listen(Number(process.env.PORT))
console.log('listening')
