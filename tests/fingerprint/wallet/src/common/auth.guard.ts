import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common'

@Injectable()
export class ScopeGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const { headers } = context.switchToHttp().getRequest()
    if (headers['x-scope'] === 'none')
      throw new ForbiddenException(`Client ${headers['x-client']} lacks scope wallet.write`)
    return true
  }
}
