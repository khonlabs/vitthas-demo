import type { IssueKind } from '@vitthas/contracts'
import { Bug, CircleAlert, Hourglass, type LucideIcon, Repeat2, Timer } from 'lucide-react'

type Kind = {
  label: string
  Icon: LucideIcon
  /** ลองทำอะไรต่อ หน้าข้อผิดพลาดมีรายละเอียดของตัวเองจึงไม่ต้องแนะนำที่นี่ */
  advice?: string
}

/** ชื่อและคำแนะนำของปัญหาแต่ละชนิด ใช้เหมือนกันทุกหน้า */
export const KINDS: Record<IssueKind, Kind> = {
  error: { label: 'ข้อผิดพลาด', Icon: Bug },
  error_rate_regression: {
    label: 'ล้มเหลวบ่อยขึ้น',
    Icon: CircleAlert,
    advice: 'เปิดข้อผิดพลาดที่เกิดบ่อยที่สุดในหลักฐาน แล้วเทียบ stack trace กับไฟล์ที่เปลี่ยนใน deploy นี้',
  },
  latency_regression: {
    label: 'ช้าลง',
    Icon: Timer,
    advice: 'เปิด trace ตัวอย่างไปที่ขั้นตอนที่ใช้เวลาเพิ่ม แล้วเทียบกับไฟล์ที่เปลี่ยนใน deploy นี้',
  },
  repeated_query: {
    label: 'Query ซ้ำ',
    Icon: Repeat2,
    advice: 'ดึงทุกแถวด้วย query เดียวแทนการวนส่งทีละแถว',
  },
  slow_dependency: {
    label: 'รอบริการภายนอก',
    Icon: Hourglass,
    advice: 'ตั้ง timeout ให้สั้นลง เก็บคำตอบไว้ใช้ซ้ำ หรือย้ายไปทำในงานเบื้องหลังถ้าผู้ใช้ไม่ต้องรอผล',
  },
}
