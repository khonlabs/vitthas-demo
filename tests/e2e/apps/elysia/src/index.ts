// The test puts the code from the Connect page above this line, and `app` comes from that code
app
  .get(
    '/orders/:id',
    async ({ params }) => {
      await Bun.sleep(20)
      if (params.id === '0') throw new TypeError('Cannot read order 0')
      return { id: params.id }
    },
    {
      beforeHandle: async function requireUser() {
        await Bun.sleep(2)
      },
    },
  )
  .listen(Number(process.env.PORT))
