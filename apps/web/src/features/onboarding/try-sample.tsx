import { Link } from '@tanstack/react-router'
import { Button } from '~/components/ui/button'
import { useProjectsIn } from '~/lib/scope'
import { useCreateSample } from './use-create-sample'

/** ทางเลือกของคนที่อยากเห็นก่อนว่าได้อะไร หายไปเมื่อมีข้อมูลจริงของตัวเองแล้ว */
export function TrySample({ organizationId }: { organizationId: string }) {
  const projects = useProjectsIn(organizationId)
  const create = useCreateSample(organizationId)
  if (projects.some((project) => !project.sample && project.services.length > 0)) return null
  const existing = projects.find((project) => project.sample)
  return (
    <aside className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t pt-6">
      <div className="min-w-0">
        <p className="font-medium">อยากเห็นก่อนว่าใช้ทำอะไรได้</p>
        <p className="text-[13px] text-muted-foreground">ลองกับร้านค้าจำลองที่มีปัญหาให้หา ลบออกได้ทุกเมื่อ</p>
      </div>
      {existing ? (
        <Button
          variant="outline"
          size="lg"
          className="px-4"
          nativeButton={false}
          render={<Link to="/" search={{ project: existing.slug }} />}
        >
          เปิดข้อมูลตัวอย่าง
        </Button>
      ) : (
        <Button
          variant="outline"
          size="lg"
          className="px-4"
          focusableWhenDisabled
          disabled={create.isPending || create.isSuccess}
          onClick={() => create.mutate()}
        >
          ลองกับข้อมูลตัวอย่าง
        </Button>
      )}
    </aside>
  )
}
