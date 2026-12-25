import { IssueExplanationSchema } from '@vitthas/contracts'
import { Elysia } from 'elysia'
import type { Context } from '../context'
import { NotBuiltError } from '../errors'
import { guards } from '../guards'

const notBuilt = () => {
  throw new NotBuiltError()
}

/**
 * endpoint ที่ตกลงรูปแบบข้อมูลแล้วแต่ยังไม่ได้เขียนการทำงาน ใครรับส่วนไหนดู docs/wiki/plan.md
 * ผู้ที่รับไปทำย้าย route ออกจากไฟล์นี้ไปไว้ใน module ของตัวเอง หน้าจอที่เรียกอยู่แล้วจะใช้งานได้ทันที
 */
export const planned = (context: Context) =>
  new Elysia({ name: 'planned', prefix: '/projects/:project' })
    .use(guards(context))
    .post('/issues/:issue/explanation', { project: true, response: IssueExplanationSchema }, notBuilt)
