import { useMutation, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CountChart } from '~/components/charts'
import { LayerTag } from '~/components/layers'
import { Stack } from '~/components/stack'
import { TraceTable } from '~/components/trace-table'
import { Badge, Button, Card, CardHead, PageHead, RouteName, ServiceTag, TextLink } from '~/components/common'
import { api } from '~/lib/api'
import { ago, dateTime, int, time } from '~/lib/format'
import { queries } from '~/lib/queries'
import type { ErrorStatus } from '~/schemas'

export const Route = createFileRoute('/errors/$fingerprint')({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(queries.error(params.fingerprint)),
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.group.type ?? 'ข้อผิดพลาด'} | Vitthas` }] }),
  component: ErrorPage,
})

function ErrorPage() {
  const { fingerprint } = Route.useParams()
  const { data } = useSuspenseQuery(queries.error(fingerprint))
  const client = useQueryClient()
  const setStatus = useMutation({
    mutationFn: (s: ErrorStatus) => api.setErrorStatus(fingerprint, s),
    onSuccess: () => client.invalidateQueries({ queryKey: ['errors'] }),
  })
  const g = data.group
  const deploy = g.suspectDeploy
  return (
    <>
      <PageHead
        back={<Link to="/errors">ข้อผิดพลาด</Link>} title={g.type}
        note={<span className="font-mono text-[13px] break-words">{g.message}</span>}
      >
        <div className="flex items-center gap-2">
          {g.status !== 'open' && <Badge tone={g.status === 'resolved' ? 'good' : 'neutral'}>{g.status === 'resolved' ? 'แก้แล้ว' : 'ไม่สนใจ'}</Badge>}
          {g.status === 'open' ? (
            <>
              <Button disabled={setStatus.isPending} onClick={() => setStatus.mutate('ignored')}>ไม่สนใจ</Button>
              <Button kind="primary" disabled={setStatus.isPending} onClick={() => setStatus.mutate('resolved')}>ทำเครื่องหมายว่าแก้แล้ว</Button>
            </>
          ) : <Button disabled={setStatus.isPending} onClick={() => setStatus.mutate('open')}>เปิดใหม่</Button>}
        </div>
      </PageHead>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          {deploy && (
            <Card className="border-l-critical border-l-[3px] px-4 py-3">
              <strong className="font-semibold">น่าจะมาจาก deploy {deploy.service} {deploy.version}</strong>
              <p>
                พบครั้งแรกเวลา {time(g.firstSeen)} น. หลัง deploy {Math.max(1, Math.round((g.firstSeen - deploy.ts) / 60_000))} นาที และไม่เคยพบก่อนหน้านั้นใน 24 ชั่วโมงล่าสุด{' '}
                <TextLink to="/deploys/$deployId" params={{ deployId: deploy.id }}>ดู deploy นี้</TextLink>
              </p>
            </Card>
          )}
          <CountChart buckets={data.buckets} bucketMs={data.bucketMs} deploys={deploy ? [deploy] : []} />
          <Card className="overflow-hidden">
            <CardHead title="Stack trace" note="ตัวหนาคือโค้ดของแอป" />
            <div className="border-border border-t px-1"><Stack frames={data.stack} /></div>
          </Card>
          <Card>
            <CardHead title="Trace ที่เกิดเหตุล่าสุด" />
            <TraceTable items={data.traces} showRoute={false} withDate />
          </Card>
        </div>
        <div className="space-y-4">
          <Card className="px-4 py-3.5">
            <dl className="space-y-2.5 [&_dt]:text-muted-foreground [&_dt]:text-[13px]">
              <div><dt>เกิดขึ้น</dt><dd>{int(g.count)} ครั้ง</dd></div>
              <div><dt>พบครั้งแรก</dt><dd>{dateTime(g.firstSeen)} น.</dd></div>
              <div><dt>ล่าสุด</dt><dd>{ago(g.lastSeen)}</dd></div>
              <div><dt>บริการ</dt><dd><ServiceTag service={g.service} /></dd></div>
              <div><dt>Route</dt><dd><Link to="/routes/$routeId" params={{ routeId: g.routeId }} className="hover:underline"><RouteName method={g.method} path={g.path} /></Link></dd></div>
              <div><dt>ชั้นที่เกิด</dt><dd><LayerTag layer={g.layer} /> <span className="font-mono text-xs break-all">{g.thrownIn}</span></dd></div>
            </dl>
          </Card>
          <Card className="px-4 py-3.5">
            <h2 className="text-[15px] font-semibold">รวมกลุ่มอย่างไร</h2>
            <p className="text-muted-foreground mb-3 text-[13px]">ตัดค่าที่เปลี่ยนทุกครั้งออกจากข้อความ แล้วนำไป hash รวมกับชนิดและเฟรมของแอป 3 อันบน</p>
            {data.rawMessages.length > 1 && (
              <>
                <h3 className="text-[13px] font-medium">ข้อความจริงที่ต่างกัน</h3>
                <ul className="text-muted-foreground mt-1 mb-3 space-y-1 font-mono text-xs">{data.rawMessages.map((m) => <li key={m} className="break-words">{m}</li>)}</ul>
              </>
            )}
            <h3 className="text-[13px] font-medium">สิ่งที่นำไป hash</h3>
            <pre className="bg-muted mt-1 rounded-md p-3 font-mono text-xs break-words whitespace-pre-wrap">{data.fingerprintInput.join('\n')}</pre>
            <h3 className="mt-3 text-[13px] font-medium">Fingerprint</h3>
            <code className="font-mono text-[13px]">{g.fingerprint}</code>
          </Card>
        </div>
      </div>
    </>
  )
}
