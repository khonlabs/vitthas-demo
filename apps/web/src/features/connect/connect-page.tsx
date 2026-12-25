import { useSuspenseQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { CreatedApiKey } from '@vitthas/contracts'
import { Plug } from 'lucide-react'
import { useState } from 'react'
import { PageHeader, Section } from '~/components/page'
import { EmptyState } from '~/components/states'
import { buttonVariants } from '~/components/ui/button'
import { ConnectGuide } from '~/features/onboarding/connect-guide'
import { queries } from '~/lib/queries'
import { useProject } from '~/lib/scope'
import { ApiKeys } from './api-keys'
import { Mapping } from './mapping'
import { Sampling } from './sampling'

export function ConnectPage() {
  const { slug, sample, organizationId } = useProject()
  return (
    <>
      <PageHeader title="การเชื่อมต่อ" note="แอปที่ส่ง trace ด้วย OpenTelemetry เชื่อมเข้ามาได้ทันทีด้วยที่อยู่และ API key" />
      {/* key ที่เพิ่งสร้างและค่าที่ลองปรับเป็นของแต่ละโปรเจกต์ */}
      <div key={slug} className="space-y-14">
        {sample ? <OwnProjectFirst organizationId={organizationId} /> : <Connection project={slug} />}
        <Sampling project={slug} />
        <Mapping />
      </div>
    </>
  )
}

function Connection({ project }: { project: string }) {
  const { data } = useSuspenseQuery(queries.connection(project))
  const [created, setCreated] = useState<CreatedApiKey>()
  return (
    <div className="grid items-start gap-x-12 gap-y-14 xl:grid-cols-2">
      <ApiKeys project={project} keys={data.apiKeys} created={created} onCreated={setCreated} />
      <Section title="ต่อแอปใหม่">
        <ConnectGuide endpoint={data.endpoint} apiKey={created?.secret} />
      </Section>
    </div>
  )
}

/** trace จริงที่ปนกับข้อมูลตัวอย่างแยกออกจากกันทีหลังไม่ได้ */
const OwnProjectFirst = ({ organizationId }: { organizationId: string }) => (
  <div className="rounded-xl border border-dashed">
    <EmptyState
      icon={Plug}
      title="ต่อแอปของคุณในโปรเจกต์ของตัวเอง"
      action={
        <Link
          to="/projects/new"
          search={{ organization: organizationId }}
          className={buttonVariants({ size: 'lg', className: 'px-4' })}
        >
          สร้างโปรเจกต์
        </Link>
      }
    >
      โปรเจกต์นี้มีแต่ข้อมูลตัวอย่าง แยกกันไว้จะได้ไม่ปนกับ trace จริง
    </EmptyState>
  </div>
)
