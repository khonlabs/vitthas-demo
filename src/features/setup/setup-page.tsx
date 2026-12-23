import { PageHeader } from '~/components/page'
import { FRAMEWORKS } from '~/lib/frameworks'
import { useScope } from '~/lib/scope'
import { Install } from './install'
import { Mapping } from './mapping'
import { Sampling } from './sampling'

export function SetupPage() {
  const { project } = useScope()
  return (
    // ค่าที่เลือกไว้เป็นของแต่ละโปรเจกต์
    <div key={project}>
      <PageHeader
        title={`เชื่อมต่อได้ ${Object.keys(FRAMEWORKS).length} เฟรมเวิร์ก`}
        note="ติดตั้ง adapter ในแอป แล้วทุกขั้นตอนที่เฟรมเวิร์กทำจะปรากฏใน trace ด้วยชื่อที่คุณคุ้นเคย"
      />
      <div className="space-y-14">
        <Install />
        <Mapping />
        <Sampling />
      </div>
    </div>
  )
}
