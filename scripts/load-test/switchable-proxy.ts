import { type AddressInfo, connect, createServer, type Socket } from 'node:net'
import { pipeline } from 'node:stream'

/** A path to a database that can be cut halfway. It simulates an outage without stopping the real one that other work uses. */
export async function createSwitchableProxy(port: number) {
  const sockets = new Set<Socket>()
  let online = true
  const server = createServer((client) => {
    if (!online) return void client.destroy()
    const database = connect({ host: '127.0.0.1', port })
    for (const socket of [client, database]) {
      sockets.add(socket)
      socket.once('close', () => sockets.delete(socket))
    }
    pipeline(client, database, client, () => {})
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const cut = () => {
    for (const socket of sockets) socket.destroy()
  }
  return {
    port: (server.address() as AddressInfo).port,
    async outage(ms: number) {
      online = false
      cut()
      await Bun.sleep(ms)
      online = true
    },
    stop() {
      cut()
      server.close()
    },
  }
}
