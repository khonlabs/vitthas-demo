import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import {
  type ArgumentMetadata,
  type ArgumentsHost,
  Body,
  Catch,
  Controller,
  createParamDecorator,
  type ExceptionFilter,
  Get,
  Inject,
  Injectable,
  mixin,
  Module,
  Post,
  UseFilters,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { Type } from 'class-transformer'
import { IsInt, ValidateNested } from 'class-validator'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The same way `@nestjs/passport` makes `AuthGuard('jwt')` */
function AuthGuard() {
  class MixinAuthGuard {
    async canActivate() {
      await wait(2)
      return true
    }
  }
  return mixin(MixinAuthGuard)
}

const CurrentUser = createParamDecorator(async function currentUser() {
  await wait(2)
  return { id: 1 }
})

class Line {
  @IsInt()
  quantity!: number
}

class NewOrder {
  @IsInt()
  amount!: number

  @ValidateNested({ each: true })
  @Type(() => Line)
  lines!: Line[]
}

class StripeClient {
  async balance() {
    await wait(2)
    return 100
  }
}

const mailer = {
  async send() {
    await wait(2)
  },
}

/** Keeps a class, a callback and a listener of its own, the way a TypeORM repository and many clients do */
class Repository {
  readonly changes = new EventEmitter()

  constructor(
    readonly target: unknown,
    readonly serialize: () => string,
  ) {
    this.changes.on('change', this.refresh)
  }

  refresh() {}

  async close() {
    await wait(2)
    this.changes.off('change', this.refresh)
    return {
      target: this.target === Line,
      serialize: this.serialize === serialize,
      listeners: this.changes.listenerCount('change'),
    }
  }
}

const serialize = () => 'line'

/** Its error can be read but not replaced */
class StrictPipe extends ValidationPipe {}
Object.defineProperty(StrictPipe.prototype, 'transform', {
  value(this: ValidationPipe, value: unknown, metadata: ArgumentMetadata) {
    return ValidationPipe.prototype.transform.call(Object.freeze(this), value, metadata)
  },
})

@Injectable()
class AccountService {
  constructor(
    @Inject('PAYMENTS') private readonly payments: StripeClient,
    @Inject('MAILER') private readonly mails: typeof mailer,
  ) {}

  show = async (user: { id: number }) => {
    const balance = await this.payments.balance()
    await this.mails.send()
    return { ...user, balance }
  }
}

class AccountFrozen extends Error {}

@Catch(AccountFrozen)
class AccountFrozenFilter implements ExceptionFilter {
  constructor(@Inject(HttpAdapterHost) private readonly host: HttpAdapterHost) {}

  async catch(_: AccountFrozen, host: ArgumentsHost) {
    await wait(2)
    this.host.httpAdapter.reply(host.switchToHttp().getResponse(), { frozen: true }, 409)
  }
}

@Controller('account')
class AccountController {
  constructor(
    @Inject(AccountService) private readonly accounts: AccountService,
    @Inject('LINES') private readonly lines: Repository,
    @Inject('FILES') private readonly files: typeof fs,
  ) {}

  @Get('untouched')
  async untouched() {
    return { ...(await this.lines.close()), files: this.files === fs && fs.existsSync.name === 'existsSync' }
  }

  @Post('strict')
  strict(@Body(new StrictPipe({ expectedType: NewOrder })) order: NewOrder) {
    return order
  }

  @Get()
  @UseGuards(AuthGuard())
  show(@CurrentUser() user: { id: number }) {
    return this.accounts.show(user)
  }

  @Post('orders')
  order(
    @Body(new ValidationPipe({ expectedType: NewOrder, whitelist: true, forbidNonWhitelisted: true }))
    order: NewOrder,
  ) {
    return order
  }

  @Get('frozen')
  @UseFilters(AccountFrozenFilter)
  frozen() {
    throw new AccountFrozen('account 42 is frozen')
  }
}

/** Providers, filters and arguments made in every way that NestJS offers */
@Module({
  controllers: [AccountController],
  providers: [
    AccountService,
    { provide: 'PAYMENTS', useFactory: () => new StripeClient() },
    { provide: 'MAILER', useValue: mailer },
    { provide: 'LINES', useFactory: () => new Repository(Line, serialize) },
    { provide: 'FILES', useValue: fs },
  ],
})
export class AccountModule {}
