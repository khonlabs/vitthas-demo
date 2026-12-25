import 'reflect-metadata'
import { EventEmitter } from 'node:events'
import type { ServerResponse } from 'node:http'
import {
  type CallHandler,
  type CanActivate,
  Controller,
  type ExecutionContext,
  Get,
  Inject,
  Injectable,
  type MiddlewareConsumer,
  Module,
  type NestInterceptor,
  type NestMiddleware,
  type NestModule,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Scope,
  SetMetadata,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { APP_INTERCEPTOR, NestFactory, Reflector } from '@nestjs/core'
import { FastifyAdapter } from '@nestjs/platform-fastify'
import { Interval, ScheduleModule } from '@nestjs/schedule'
import { VitthasModule } from '@vitthas/nestjs'
import { defer, delay, map, type Observable, Subject } from 'rxjs'
import { AccountModule } from './account-module'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

@Injectable()
class BankClient {
  async charge(id: number) {
    const response = await fetch(`${process.env.BANK_URL}/charges/tok_9f8e7d6c5b4a?key=secret`)
    return { id, ...((await response.json()) as object) }
  }
}

@Injectable()
class OrdersService {
  readonly changes = new Subject<number>()

  constructor(@Inject(BankClient) private readonly bank: BankClient) {}

  async find(id: number) {
    await wait(3)
    if (id === 404) throw new NotFoundException()
    if (id === 500) throw new Error('The database did not answer')
    return { id, label: this.label(id) }
  }

  pay(id: number) {
    return this.bank.charge(id)
  }

  watch(id: number): Observable<{ id: number }> {
    return defer(() => Promise.resolve({ id })).pipe(delay(5))
  }

  subject() {
    return this.changes
  }

  private label(id: number) {
    return `#${id}`
  }
}

@Injectable({ scope: Scope.REQUEST })
class CartService {
  constructor(@Inject('SESSION') private readonly session: { items: number }) {}

  async load() {
    await wait(2)
    return this.session
  }
}

async function readSession() {
  await wait(2)
  return { items: 1 }
}

@Injectable()
class StockService {
  private readonly sales = new EventEmitter()

  constructor() {
    this.sales.on('sale', this.count)
  }

  count() {}

  close() {
    this.sales.off('sale', this.count)
    return this.sales.listenerCount('sale')
  }
}

@Injectable()
class CleanupService {
  @Interval(100)
  async removeExpired() {
    await wait(2)
  }
}

@Injectable()
class RolesGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext) {
    await wait(2)
    const role = this.reflector.get<string>('role', context.getHandler())
    return context.switchToHttp().getRequest().headers.role === role
  }
}

@Injectable()
class TimingInterceptor implements NestInterceptor {
  intercept(_: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(map((data) => data))
  }
}

@Injectable()
class EnvelopeInterceptor implements NestInterceptor {
  async intercept(_: ExecutionContext, next: CallHandler) {
    await wait(1)
    return next.handle().pipe(map((data) => ({ data })))
  }
}

@Injectable()
class LocaleMiddleware implements NestMiddleware {
  async use(_: unknown, __: unknown, next: () => void) {
    await wait(1)
    next()
  }
}

/** The way `ClsMiddleware` of nestjs-cls is written */
@Injectable()
class ArrowMiddleware implements NestMiddleware {
  use = (_: unknown, response: ServerResponse, next: () => void) => {
    response.setHeader('x-arrow', 'yes')
    next()
  }
}

const guardWithoutClass: CanActivate = Object.assign(Object.create(null), { canActivate: () => true })

function requestId(_: unknown, __: unknown, next: () => void) {
  next()
}

@Controller('orders')
class OrdersController {
  constructor(@Inject(OrdersService) private readonly orders: OrdersService) {}

  @Get(':id')
  find(@Param('id', ParseIntPipe) id: number) {
    return this.orders.find(id)
  }

  @Get(':id/watch')
  watch(@Param('id', ParseIntPipe) id: number) {
    return this.orders.watch(id)
  }

  @Get('changes/same')
  sameSubject() {
    return { same: this.orders.subject() === this.orders.changes }
  }

  @Post(':id/pay')
  @SetMetadata('role', 'member')
  @UseGuards(RolesGuard)
  @UseInterceptors(EnvelopeInterceptor)
  pay(@Param('id', ParseIntPipe) id: number) {
    return this.orders.pay(id)
  }
}

@Controller('cart')
class CartController {
  constructor(
    @Inject(CartService) private readonly cart: CartService,
    @Inject(StockService) private readonly stock: StockService,
  ) {}

  @Get('listeners')
  listeners() {
    return { left: this.stock.close() }
  }

  @Get()
  @UseGuards(guardWithoutClass)
  load() {
    return this.cart.load()
  }
}

@Module({
  imports: [VitthasModule.forRoot(), ScheduleModule.forRoot(), AccountModule],
  controllers: [OrdersController, CartController],
  providers: [
    BankClient,
    OrdersService,
    CartService,
    { provide: 'SESSION', scope: Scope.REQUEST, useFactory: readSession },
    StockService,
    CleanupService,
    { provide: APP_INTERCEPTOR, useClass: TimingInterceptor },
  ],
})
class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LocaleMiddleware, requestId).exclude('cart').forRoutes('*path')
    consumer.apply(ArrowMiddleware).forRoutes('cart')
  }
}

const app = process.env.FASTIFY
  ? await NestFactory.create(AppModule, new FastifyAdapter(), { logger: ['error', 'warn'] })
  : await NestFactory.create(AppModule, { logger: ['error', 'warn'] })
app.use(function verifySignature(_: unknown, __: unknown, next: () => void) {
  next()
})
app.enableShutdownHooks()
await app.listen(Number(process.env.PORT))
console.log('listening')
