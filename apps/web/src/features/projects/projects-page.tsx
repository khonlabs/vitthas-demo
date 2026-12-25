import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { Project, ProjectSummary, Range } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'
import { ToneBadge } from '~/components/badges'
import { SparkLine } from '~/components/charts/spark'
import { PageHeader } from '~/components/page'
import { ProjectMark } from '~/components/project-mark'
import { describeChange } from '~/components/route-change'
import { PageSkeleton, Stale } from '~/components/states'
import { Badge } from '~/components/ui/badge'
import { int, ms, percent } from '~/lib/format'
import { queries } from '~/lib/queries'
import { scopeSearch, useProjects, useScope } from '~/lib/scope'

export function ProjectsPage() {
  const { range } = useScope()
  const projects = useProjects()
  const { data, isPlaceholderData } = useQuery(queries.projectSummaries(range))
  if (!data) return <PageSkeleton />
  return (
    <Stale active={isPlaceholderData}>
      <PageHeader
        title={headline(data)}
        note="แต่ละบริการใช้ adapter ของเฟรมเวิร์กตัวเอง แต่ส่งข้อมูลมาในรูปแบบเดียวกัน"
      />
      <ul className="grid gap-4">
        {projects.map((project) => {
          // โปรเจกต์ที่เพิ่งสร้างยังไม่มีตัวเลขจนกว่าจะโหลดรอบใหม่
          const summary = data.find((s) => s.slug === project.slug)
          return summary && <ProjectRow key={project.id} project={project} summary={summary} range={range} />
        })}
      </ul>
    </Stale>
  )
}

/** เรื่องที่ควรดูก่อนที่สุดของทุกโปรเจกต์รวมกัน */
function headline(summaries: ProjectSummary[]) {
  const slower = summaries.filter((s) => s.insights.length > 0).length
  if (slower) return `${slower} จาก ${summaries.length} โปรเจกต์มี route ที่แย่ลงหลัง deploy`
  const failing = summaries.filter((s) => s.openErrors > 0).length
  if (failing) return `${failing} จาก ${summaries.length} โปรเจกต์มีข้อผิดพลาดที่ยังไม่แก้`
  return 'ไม่มีข้อผิดพลาดค้างอยู่ในทุกโปรเจกต์'
}

function ProjectRow({
  project,
  summary,
  range,
}: {
  project: Project
  summary: ProjectSummary
  range: Range
}) {
  const { stats, trend, openErrors, insights } = summary
  return (
    <li className="relative grid gap-x-8 gap-y-5 rounded-xl border p-5 transition-[border-color,box-shadow] duration-200 hover:border-primary/60 hover:shadow-md lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <ProjectMark name={project.name} className="bg-primary text-primary-foreground" />
          <div>
            <h2 className="text-lg leading-tight font-semibold">
              <Link
                to="/"
                search={scopeSearch({ project: project.slug, range, service: 'all' })}
                className="row-link"
              >
                {project.name}
              </Link>
            </h2>
            <p className="text-[13px] text-muted-foreground">
              {project.sample ? 'ข้อมูลตัวอย่าง' : project.slug}
            </p>
          </div>
        </div>
        <ul className="mt-4 flex flex-wrap gap-2">
          {project.services.map((s) => (
            <li key={s.id}>
              <Badge variant="outline" className="h-7 gap-1.5 rounded-md px-2.5 text-[13px] font-normal">
                {s.id}
                <span className="font-medium">{frameworkLabel(s.framework)}</span>
              </Badge>
            </li>
          ))}
        </ul>
        <Status insights={insights} openErrors={openErrors} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-8 gap-y-3 lg:justify-end">
        <SparkLine values={trend} width={200} height={64} label={`แนวโน้ม p95 ของ ${project.name}`} />
        <dl className="grid grid-cols-3 gap-6 tabular-nums">
          <Figure label="p95" value={ms(stats.p95)} />
          <Figure label="ล้มเหลว" value={percent(stats.errorRate)} />
          <Figure label="คำขอ" value={int(stats.count)} />
        </dl>
      </div>
    </li>
  )
}

const CHIPS = 2

function Status({ insights, openErrors }: Pick<ProjectSummary, 'insights' | 'openErrors'>) {
  const rest = insights.length - CHIPS
  return (
    <ul className="mt-4 flex flex-wrap gap-2">
      {insights.slice(0, CHIPS).map(({ deploy, route }) => (
        <li key={`${deploy.id} ${route.routeId}`}>
          <ToneBadge tone="critical">
            {route.method} {route.path} {describeChange(route)}
          </ToneBadge>
        </li>
      ))}
      {rest > 0 && (
        <li>
          <ToneBadge tone="critical">อีก {rest} route</ToneBadge>
        </li>
      )}
      <li>
        <ToneBadge tone={openErrors ? 'warn' : 'good'}>
          {openErrors ? `ข้อผิดพลาดที่ยังไม่แก้ ${openErrors} กลุ่ม` : 'ไม่มีข้อผิดพลาดค้างอยู่'}
        </ToneBadge>
      </li>
    </ul>
  )
}

const Figure = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="text-lg font-semibold">{value}</dd>
  </div>
)
