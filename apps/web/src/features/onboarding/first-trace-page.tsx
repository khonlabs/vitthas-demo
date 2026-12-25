import { useSuspenseQuery } from '@tanstack/react-query'
import type { Project } from '@vitthas/contracts'
import { toast } from 'sonner'
import { PageHeader } from '~/components/page'
import { Button } from '~/components/ui/button'
import { useCreateApiKey } from '~/features/connect/use-create-api-key'
import { queries } from '~/lib/queries'
import { useProject } from '~/lib/scope'
import { FirstConnection } from './first-connection'

/** แสดงแทนทุกหน้าที่ต้องมีข้อมูล จนกว่าโปรเจกต์จะได้รับ trace แรก */
export function FirstTracePage() {
  const project = useProject()
  // key ที่เพิ่งสร้างเป็นของแต่ละโปรเจกต์
  return <WaitingProject key={project.id} project={project} />
}

function WaitingProject({ project: { name, slug, organizationId } }: { project: Project }) {
  const { data } = useSuspenseQuery(queries.connection(slug))
  const createKey = useCreateApiKey(slug)
  const create = () =>
    createKey.mutate(
      { name: `คีย์ที่ ${data.apiKeys.length + 1}` },
      { onError: (error) => toast.error(error.message) },
    )
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader title={`${name} ยังไม่มีข้อมูล`} note="ต่อแอปตามขั้นตอนนี้ แล้วทุกหน้าจะเริ่มใช้งานได้" />
      <FirstConnection
        organizationId={organizationId}
        project={slug}
        endpoint={data.endpoint}
        apiKey={createKey.data?.secret}
        keyHelp={
          !createKey.data && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 text-[13px]">
              ไม่ได้เก็บ API key ไว้
              <Button variant="outline" size="sm" disabled={createKey.isPending} onClick={create}>
                สร้างใหม่แล้วใส่ให้ในไฟล์นี้
              </Button>
            </p>
          )
        }
      />
    </div>
  )
}
