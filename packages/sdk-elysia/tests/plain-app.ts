import { node } from '@elysiajs/node'
import { vitthas } from '@vitthas/elysia'
import { Elysia } from 'elysia'

/** An app without hooks of its own that signs its cookies. Elysia compiles both into other code than it does with the SDK. */
new Elysia({
  adapter: typeof Bun === 'undefined' ? node() : undefined,
  cookie: { secrets: 'secret', sign: ['session'] },
})
  .use(vitthas())
  .get('/', () => 'ok')
  .get(
    '/events',
    () =>
      new ReadableStream({
        start(stream) {
          stream.enqueue('data: 1\n\n')
          stream.close()
        },
      }),
  )
  .get('/refused', async function* () {
    if (process.env.PORT) throw new Error('The export never started')
    yield 'first'
  })
  .listen(Number(process.env.PORT), () => console.log('listening'))
