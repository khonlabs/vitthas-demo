import type { Cited, Explanation } from '@vitthas/contracts'
import type { Facts } from './facts'
import { inventedIn } from './grounding'

export type Review = {
  /** เหลือเฉพาะข้อที่หลักฐานรองรับ null เมื่อเหลือไม่พอให้เป็นคำอธิบาย */
  supported: Explanation | null
  /** เหตุผลที่แต่ละข้อไม่ผ่าน ใช้บอก AI ให้แก้ */
  problems: string[]
}

/** ตรวจทุกข้อกับหลักฐานที่ข้อนั้นอ้าง ข้อที่ไม่ผ่านไม่ถึงผู้ใช้ */
export function review(explanation: Explanation, { headline, evidence }: Facts): Review {
  const factOf = new Map(evidence.map(({ id, fact }) => [id, fact]))
  const problems: string[] = []

  const reject = (text: string, reason: string) => {
    problems.push(`"${text}" ${reason}`)
    return false
  }
  const isGrounded = (text: string, facts: string[], names: 'all' | 'places') => {
    const invented = inventedIn(text, [headline, ...facts].join('\n'), { names })
    return invented.length === 0 || reject(text, `ไม่พบในหลักฐานที่อ้าง: ${invented.join(', ')}`)
  }
  const isSupported =
    (names: 'all' | 'places') =>
    ({ text, evidence: cited }: Cited) => {
      const missing = cited.filter((id) => !factOf.has(id))
      if (cited.length === 0) return reject(text, 'ไม่ได้อ้างหลักฐาน')
      if (missing.length > 0) return reject(text, `อ้างหลักฐานที่ไม่มีจริง: ${missing.join(', ')}`)
      return isGrounded(
        text,
        cited.map((id) => factOf.get(id)!),
        names,
      )
    }

  const summary = isSupported('all')(explanation.summary)
  const claims = explanation.claims.filter(isSupported('all'))
  const nextSteps = explanation.nextSteps.filter(isSupported('places'))
  const unknowns = explanation.unknowns.filter((text) => isGrounded(text, [...factOf.values()], 'all'))
  return {
    supported:
      summary && claims.length > 0 ? { summary: explanation.summary, claims, nextSteps, unknowns } : null,
    problems,
  }
}
