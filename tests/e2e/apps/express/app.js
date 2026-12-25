/* แอปที่ไม่มี SDK ของ Vitthas ใช้พิสูจน์ว่า OpenTelemetry มาตรฐานได้ trace จริงโดยไม่แก้โค้ด */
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
