import 'reflect-metadata'
import { type DynamicModule, Inject, Module, type OnApplicationShutdown } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { flush, getRuntime, start, traceJob, traceService, type VitthasOptions } from '@vitthas/sdk'
import { traceClasses } from './classes'
import { traceClients } from './clients'
import { traceEnhancers } from './enhancers'
import { traceInstances } from './instances'
import { traceMessages } from './messages'
import { traceHttpAdapter } from './middleware'

export { flush, traceJob, traceService, type VitthasOptions }

/**
 * Sends every step of a NestJS app to Vitthas. Add it once to the `imports` of the root module.
 *
 * ```ts
 * @Module({ imports: [VitthasModule.forRoot()] })
 * export class AppModule {}
 * ```
 */
@Module({})
export class VitthasModule implements OnApplicationShutdown {
  static forRoot(options?: VitthasOptions): DynamicModule {
    start('nestjs', options)
    if (getRuntime()) {
      traceClasses()
      traceEnhancers()
      traceInstances()
      traceMessages()
      traceClients()
    }
    return { module: VitthasModule }
  }

  constructor(@Inject(HttpAdapterHost) { httpAdapter }: HttpAdapterHost) {
    if (getRuntime() && httpAdapter) traceHttpAdapter(httpAdapter)
  }

  onApplicationShutdown() {
    return flush()
  }
}
