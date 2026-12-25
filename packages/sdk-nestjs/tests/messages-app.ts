import 'reflect-metadata'
import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo'
import { type CanActivate, Controller, Get, Inject, Injectable, Module, UseGuards } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { EventEmitter2, EventEmitterModule, OnEvent } from '@nestjs/event-emitter'
import { Field, GraphQLModule, Int, ObjectType, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql'
import {
  type ClientProxy,
  ClientsModule,
  EventPattern,
  MessagePattern,
  type MicroserviceOptions,
  Payload,
  RpcException,
  Transport,
} from '@nestjs/microservices'
import { WsAdapter } from '@nestjs/platform-ws'
import { MessageBody, SubscribeMessage, WebSocketGateway, WsException } from '@nestjs/websockets'
import { VitthasModule } from '@vitthas/nestjs'
import { firstValueFrom } from 'rxjs'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const stock = { host: '127.0.0.1', port: Number(process.env.STOCK_PORT) }

@Injectable()
class StockService {
  async reserve(items: number) {
    await wait(2)
    if (items === 500) throw new Error('The warehouse did not answer')
    return items
  }
}

@Injectable()
class SignedInGuard implements CanActivate {
  async canActivate() {
    await wait(2)
    return true
  }
}

@Controller()
class StockController {
  constructor(@Inject(StockService) private readonly stock: StockService) {}

  @MessagePattern('stock.reserve')
  @UseGuards(SignedInGuard)
  reserve(@Payload() items: number) {
    if (items === 400) throw new RpcException('Not enough in stock')
    return this.stock.reserve(items)
  }

  @EventPattern('order.paid')
  async paid(@Payload() items: number) {
    await wait(20)
    return this.stock.reserve(items)
  }
}

@Controller('checkout')
class CheckoutController {
  constructor(
    @Inject('STOCK') private readonly stock: ClientProxy,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  @Get('reserve')
  async reserve() {
    return { reserved: await firstValueFrom(this.stock.send('stock.reserve', 2)) }
  }

  @Get('too-many')
  tooMany() {
    return this.stock.send('stock.reserve', 400)
  }

  @Get('broken')
  broken() {
    return this.stock.send('stock.reserve', 500)
  }

  @Get('paid')
  paid() {
    this.stock.emit('order.paid', 2)
    return { paid: true }
  }

  @Get('local')
  async local() {
    await this.events.emitAsync('order.shipped')
    return { shipped: true }
  }
}

@Injectable()
class ShippingListener {
  @OnEvent('order.shipped')
  async tellCustomer() {
    await wait(2)
  }
}

@ObjectType()
class Product {
  @Field(() => Int)
  id!: number

  @Field(() => Int)
  left!: number
}

@Resolver(() => Product)
class ProductResolver {
  constructor(@Inject(StockService) private readonly stock: StockService) {}

  @Query(() => [Product])
  @UseGuards(SignedInGuard)
  async products() {
    await wait(2)
    return [{ id: 1 }, { id: 2 }]
  }

  @Query(() => Product)
  featured() {
    return { id: 500 }
  }

  @ResolveField(() => Int)
  left(@Parent() { id }: Product) {
    return this.stock.reserve(id)
  }
}

@WebSocketGateway()
class ChatGateway {
  constructor(@Inject(StockService) private readonly stock: StockService) {}

  @SubscribeMessage('ask')
  @UseGuards(SignedInGuard)
  async ask(@MessageBody() items: number) {
    if (items === 400) throw new WsException('Ask for less')
    return { event: 'answer', data: await this.stock.reserve(items) }
  }
}

@Module({
  imports: [
    VitthasModule.forRoot(),
    EventEmitterModule.forRoot(),
    ClientsModule.register([{ name: 'STOCK', transport: Transport.TCP, options: stock }]),
    GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true }),
  ],
  controllers: [CheckoutController, StockController],
  providers: [StockService, ShippingListener, ProductResolver, ChatGateway],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: false })
app.useWebSocketAdapter(new WsAdapter(app))
app.connectMicroservice<MicroserviceOptions>({ transport: Transport.TCP, options: stock })
await app.startAllMicroservices()
await app.listen(Number(process.env.PORT))
console.log('listening')
