import { useSuspenseQuery } from '@tanstack/react-query'
import type { CreatedApiKey } from '@vitthas/contracts'
import { useState } from 'react'
import { PageHeader, Section } from '~/components/page'
import { ConnectGuide } from '~/features/onboarding/connect-guide'
import { queries } from '~/lib/queries'
import { useScope } from '~/lib/scope'
import { ApiKeys } from './api-keys'
import { Mapping } from './mapping'
import { Sampling } from './sampling'

export function ConnectPage() {
  const { project } = useScope()
  // key ที่เพิ่งสร้างและค่าที่ลองปรับเป็นของแต่ละโปรเจกต์
  return <Connection key={project} project={project} />
}

function Connection({ project }: { project: string }) {
  const { data } = useSuspenseQuery(queries.connection(project))
  const [created, setCreated] = useState<CreatedApiKey>()
  return (
    <>
      <PageHeader title="การเชื่อมต่อ" note="แอปที่ส่ง trace ด้วย OpenTelemetry เชื่อมเข้ามาได้ทันทีด้วยที่อยู่และ API key" />
      <div className="space-y-14">
        <div className="grid items-start gap-x-12 gap-y-14 xl:grid-cols-2">
          <ApiKeys project={project} keys={data.apiKeys} created={created} onCreated={setCreated} />
          <Section title="ต่อแอปใหม่">
            <ConnectGuide endpoint={data.endpoint} apiKey={created?.secret} />
          </Section>
        </div>
        <Sampling project={project} />
        <Mapping />
      </div>
    </>
  )
}
