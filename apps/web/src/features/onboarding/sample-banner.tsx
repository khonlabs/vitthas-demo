import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { type Project, SAMPLE_PROJECT } from '@vitthas/contracts'
import { ConfirmButton } from '~/components/confirm-button'
import { Button, buttonVariants } from '~/components/ui/button'
import { useDeleteProject } from '~/features/projects/use-delete-project'
import { ago } from '~/lib/format'
import { queries } from '~/lib/queries'
import { useProjectsIn } from '~/lib/scope'
import { useCreateSample } from './use-create-sample'

/** อยู่เหนือทุกหน้าของโปรเจกต์ตัวอย่าง กันไม่ให้เข้าใจว่าเป็นระบบจริง และเป็นทางออกไปต่อแอปของตัวเอง */
export function SampleBanner({ project }: { project: Project }) {
  const own = useProjectsIn(project.organizationId).find(({ sample }) => !sample)
  const { data } = useQuery({ ...queries.activity(project.slug), throwOnError: false })
  const create = useCreateSample(project.organizationId)
  const remove = useDeleteProject(project.slug)
  const busy = create.isPending || create.isSuccess || remove.isPending || remove.isSuccess
  const primary = buttonVariants({ size: 'sm', className: 'px-3' })
  return (
    <aside
      aria-label="ข้อมูลตัวอย่าง"
      className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl bg-accent/60 py-2 pr-2 pl-4"
    >
      <p className="mr-auto text-[13px]">
        <strong className="font-semibold">นี่คือข้อมูลตัวอย่าง</strong>{' '}
        {/* ข้อมูลไม่ได้ไหลเข้ามาเพิ่ม พอเก่ากว่าช่วงเวลาที่เลือกหน้าจอจะว่าง */}
        {data?.lastSeenAt && `คำขอล่าสุด ${ago(data.lastSeenAt)}`}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {project.name === SAMPLE_PROJECT && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => create.mutate()}>
            สร้างชุดใหม่
          </Button>
        )}
        <ConfirmButton
          size="sm"
          variant="ghost"
          disabled={busy}
          title="ลบข้อมูลตัวอย่างหรือไม่"
          description="โปรเจกต์ของคุณไม่เปลี่ยนแปลง และสร้างข้อมูลตัวอย่างใหม่ได้ทุกเมื่อ"
          action="ลบข้อมูลตัวอย่าง"
          onConfirm={() => remove.mutate()}
        >
          ลบ
        </ConfirmButton>
        {own ? (
          <Link to="/" search={{ project: own.slug }} className={primary}>
            ไปที่ {own.name}
          </Link>
        ) : (
          <Link to="/projects/new" search={{ organization: project.organizationId }} className={primary}>
            ต่อแอปของคุณ
          </Link>
        )}
      </div>
    </aside>
  )
}
