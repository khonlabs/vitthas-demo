/* แอปของผู้ใช้ที่ไม่รู้จัก Vitthas เลย ใช้พิสูจน์ว่าทำตามหน้าเชื่อมต่อแล้วได้ trace จริง */
const express = require('express')

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const app = express()
app.use(function requireUser(_request, _response, next) {
  setTimeout(next, 2)
})
app.get('/orders/:id', async (request, response) => {
  await wait(20)
  if (request.params.id === '0') throw new TypeError('Cannot read order 0')
  response.json({ id: request.params.id })
})
app.listen(process.env.PORT, (error) => {
  if (error) throw error
})
