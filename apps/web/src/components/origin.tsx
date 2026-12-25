import type { Issue } from '@vitthas/contracts'
import { Rocket, RotateCcw } from 'lucide-react'
import { TextLink } from '~/components/page'
import { dateTime, time } from '~/lib/format'

/** ปัญหานี้เริ่มหรือกลับมาเมื่อไร และ deploy ไหนน่าจะเป็นต้นเหตุ */
export function Origin({
  issue: { suspectDeploy: deploy, firstSeen, reopenedAt },
}: {
  issue: Pick<Issue, 'suspectDeploy' | 'firstSeen' | 'reopenedAt'>
}) {
  if (!deploy && !reopenedAt) return null
  const Icon = deploy ? Rocket : RotateCcw
  return (
    <p className="mb-8 flex items-start gap-3 rounded-xl bg-critical-soft px-4 py-3 text-critical-ink">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {reopenedAt
          ? `เคยแก้แล้วแต่กลับมาเกิดอีกเมื่อ ${dateTime(reopenedAt)} น.`
          : `พบครั้งแรก ${dateTime(firstSeen)} น.`}
        {deploy && (
          <>
            {' '}
            หลัง deploy{' '}
            <TextLink
              to="/deploys/$deployId"
              params={{ deployId: deploy.id }}
              className="text-inherit underline"
            >
              {deploy.service} {deploy.version}
            </TextLink>{' '}
            เวลา {time(deploy.ts)} น.{!reopenedAt && ' และไม่เคยพบก่อนหน้านั้น'}
          </>
        )}
      </span>
    </p>
  )
}
