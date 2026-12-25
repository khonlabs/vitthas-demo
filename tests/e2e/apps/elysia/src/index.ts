// เทสต์วางโค้ดจากหน้าเชื่อมต่อไว้เหนือบรรทัดนี้ `app` มาจากโค้ดนั้น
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
