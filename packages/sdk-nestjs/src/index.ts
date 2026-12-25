import 'reflect-metadata'
import { type DynamicModule, Inject, Module, type OnApplicationShutdown } from '@nestjs/common'
import { HttpAdapterHost, ModulesContainer } from '@nestjs/core'
import { flush, getRuntime, start, traceJob, traceService, type VitthasOptions } from '@vitthas/sdk'
import { traceModules } from './classes'
import { traceEnhancers } from './enhancers'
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
    if (getRuntime()) traceEnhancers()
    return { module: VitthasModule }
  }

  constructor(
    @Inject(ModulesContainer) modules: ModulesContainer,
    @Inject(HttpAdapterHost) { httpAdapter }: HttpAdapterHost,
  ) {
    if (!getRuntime()) return
    traceModules(modules)
    if (httpAdapter) traceHttpAdapter(httpAdapter)
  }

  onApplicationShutdown() {
    return flush()
  }
}
