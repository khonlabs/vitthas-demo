import 'reflect-metadata'
import {
  BadRequestException,
  Body,
  type CanActivate,
  Controller,
  type ExecutionContext,
  Get,
  Injectable,
  Module,
  Param,
  ParseIntPipe,
  type PipeTransform,
  Post,
  UseGuards,
} from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { z } from 'zod'
import { isSignedIn } from './session'
import { type NewOrder, OrdersService, ProductsService } from './shop'

@Injectable()
class SessionGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    return isSignedIn(context.switchToHttp().getRequest().headers.authorization)
  }
}

const NewOrderSchema = z.object({
  customerId: z.int(),
  items: z.array(z.object({ productId: z.int(), quantity: z.int().min(1) })).min(1),
})

@Injectable()
class NewOrderPipe implements PipeTransform<unknown, NewOrder> {
  transform(value: unknown) {
    const { data, error } = NewOrderSchema.safeParse(value)
    if (error) throw new BadRequestException(error.issues)
    return data
  }
}

@Controller()
class PingController {
  @Get('ping')
  ping() {
    return { ok: true }
  }
}

@Controller()
@UseGuards(SessionGuard)
class ShopController {
  constructor(
    private readonly orders: OrdersService,
    private readonly products: ProductsService,
  ) {}

  @Get('products/:id')
  product(@Param('id', ParseIntPipe) id: number) {
    return this.products.find(id)
  }

  @Get('orders/:id')
  order(@Param('id', ParseIntPipe) id: number) {
    return this.orders.find(id)
  }

  @Post('orders')
  create(@Body(NewOrderPipe) order: NewOrder) {
    return this.orders.create(order)
  }
}

/** The variants that are not chosen must not even be loaded. Standard OpenTelemetry starts from the launch command. */
async function start() {
  const imports =
    process.env.TELEMETRY === 'vitthas' ? [(await import('@vitthas/nestjs')).VitthasModule.forRoot()] : []

  @Module({
    imports,
    controllers: [PingController, ShopController],
    providers: [OrdersService, ProductsService],
  })
  class AppModule {}

  const app = await NestFactory.create(AppModule, { logger: ['error'] })
  await app.listen(3000)
}
void start()
