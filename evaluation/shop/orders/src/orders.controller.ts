import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseIntPipe,
  type PipeTransform,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common'
import { z } from 'zod'
import { type NewOrder, OrdersService } from './orders.service'
import { SessionGuard } from './session.guard'

type SignedIn = { customerId: number }

const NewOrderSchema = z.object({
  items: z.array(z.object({ productId: z.int(), quantity: z.int().min(1) })).min(1),
  coupon: z.string().optional(),
})

@Injectable()
class NewOrderPipe implements PipeTransform<unknown, NewOrder> {
  transform(value: unknown) {
    const { data, error } = NewOrderSchema.safeParse(value)
    if (error) throw new BadRequestException(error.issues)
    return data
  }
}

@Controller('orders')
@UseGuards(SessionGuard)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Req() { customerId }: SignedIn) {
    return this.orders.list(customerId)
  }

  @Get(':id')
  async find(@Req() { customerId }: SignedIn, @Param('id', ParseIntPipe) id: number) {
    const order = await this.orders.find(customerId, id)
    if (!order) throw new NotFoundException()
    return order
  }

  @Post()
  create(@Req() { customerId }: SignedIn, @Body(NewOrderPipe) order: NewOrder) {
    return this.orders.create(customerId, order)
  }
}
