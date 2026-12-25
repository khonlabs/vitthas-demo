import {
  type CanActivate,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
// The test creates this file from the code on the Connect page
import { AppModule } from './app.module'

@Injectable()
class OrdersService {
  async find(id: number) {
    await Bun.sleep(20)
    if (id === 0) throw new TypeError('Cannot read order 0')
    return { id }
  }
}

@Injectable()
class AuthGuard implements CanActivate {
  async canActivate() {
    await Bun.sleep(2)
    return true
  }
}

@Controller('orders')
@UseGuards(AuthGuard)
class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get(':id')
  find(@Param('id', ParseIntPipe) id: number) {
    return this.orders.find(id)
  }
}

@Module({ imports: [AppModule], controllers: [OrdersController], providers: [OrdersService] })
class ShopModule {}

const app = await NestFactory.create(ShopModule)
await app.listen(Number(process.env.PORT))
