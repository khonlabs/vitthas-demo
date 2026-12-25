import { Body, Controller, Get, Inject, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common'
import { AccountsService } from './accounts/accounts.service.js'
import { ScopeGuard } from './common/auth.guard.js'
import { KycClient, RatesClient } from './http/clients.js'
import { TransfersService } from './transfers/transfers.service.js'

@Controller('accounts')
@UseGuards(ScopeGuard)
export class AccountsController {
  constructor(@Inject(AccountsService) private readonly accounts: AccountsService) {}

  @Get('ledger')
  ledger() {
    return this.accounts.ledger()
  }
  @Get('sync')
  sync() {
    return this.accounts.sync()
  }
  @Get(':id')
  find(@Param('id') id: string) {
    return this.accounts.find(id)
  }
  @Get(':id/statement')
  statement(@Param('id') id: string) {
    return this.accounts.statement(id)
  }
  @Get(':page/page')
  page(@Param('page', ParseIntPipe) page: number) {
    return { page }
  }
  @Post('deposit')
  deposit(@Body() body: { amount: string }) {
    return this.accounts.deposit(body.amount)
  }
  @Post('rename')
  rename(@Body() body: { id: string; version: number; current: number }) {
    return this.accounts.rename(body.version, body.current, body.id)
  }
  @Post('currency')
  currency(@Body() body: { id: string; balance: number }) {
    return this.accounts.currency(body)
  }
}

@Controller('transfers')
export class TransfersController {
  constructor(@Inject(TransfersService) private readonly transfers: TransfersService) {}

  @Post()
  create(@Body() body: { balance: number; amount: number }) {
    return this.transfers.create(body.balance, body.amount)
  }
  @Post('schedule')
  schedule(@Body() body: { balance: number; amount: number }) {
    return this.transfers.schedule(body.balance, body.amount)
  }
  @Get('limit/:phone')
  limit(@Param('phone') phone: string) {
    return this.transfers.limit(phone)
  }
  @Get('fee/:currency')
  fee(@Param('currency') currency: string) {
    return this.transfers.fee(currency)
  }
  @Get('duplicate/:key')
  duplicate(@Param('key') key: string) {
    return this.transfers.duplicate(key)
  }
  @Get('notify')
  notify() {
    return this.transfers.notify()
  }
  @Get('bank')
  bank() {
    return this.transfers.fastestBank()
  }
  @Get('latest')
  latest() {
    return this.transfers.latest([])
  }
}

@Controller('partners')
export class PartnersController {
  constructor(
    @Inject(RatesClient) private readonly rates: RatesClient,
    @Inject(KycClient) private readonly kyc: KycClient,
  ) {}

  @Get('rates/:status')
  today(@Param('status') status: string) {
    return this.rates.today(status)
  }
  @Get('kyc/:status')
  check(@Param('status') status: string) {
    return this.kyc.check(status)
  }
}
