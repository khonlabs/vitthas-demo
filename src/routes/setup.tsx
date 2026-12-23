import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { FRAMEWORK_LABEL, LayerTag } from '~/components/layers'
import { Card, CardHead, cx, Loading, PageHead, Segmented, TableWrap } from '~/components/common'
import { int } from '~/lib/format'
import { queries } from '~/lib/queries'
import type { Framework, Layer, SamplingPolicy } from '~/schemas'

export const Route = createFileRoute('/setup')({
  loader: ({ context }) => context.queryClient.ensureQueryData(queries.sampling(DEFAULT_POLICY)),
  head: () => ({ meta: [{ title: 'การเชื่อมต่อ | Vitthas' }] }),
  component: Setup,
})

const DEFAULT_POLICY: SamplingPolicy = { keepErrors: true, slowMs: 500, baselinePercent: 10 }

const SNIPPETS: Record<Framework, string> = {
  express: `import express from 'express'
import { vitthas } from '@vitthas/express'

const app = express()
vitthas(app, {
  service: 'gateway',
  endpoint: 'http://localhost:4318',
  apiKey: process.env.VITTHAS_API_KEY,
})`,
  fastify: `import Fastify from 'fastify'
import vitthas from '@vitthas/fastify'

const app = Fastify()
await app.register(vitthas, {
  service: 'catalog-api',
  endpoint: 'http://localhost:4318',
  apiKey: process.env.VITTHAS_API_KEY,
})`,
  nestjs: `import { Module } from '@nestjs/common'
import { VitthasModule } from '@vitthas/nestjs'

@Module({
  imports: [
    VitthasModule.forRoot({
      service: 'orders-api',
      endpoint: 'http://localhost:4318',
      apiKey: process.env.VITTHAS_API_KEY,
    }),
  ],
})
export class AppModule {}`,
}

const MAPPING: { layer: Layer; express: string; fastify: string; nestjs: string }[] = [
  { layer: 'middleware', express: 'middleware', fastify: 'onRequest hook', nestjs: 'middleware, interceptor' },
  { layer: 'guard', express: 'ไม่มีโดยตรง', fastify: 'preHandler hook', nestjs: 'guard' },
  { layer: 'pipe', express: 'ไม่มีโดยตรง', fastify: 'schema validation', nestjs: 'pipe' },
  { layer: 'handler', express: 'route handler', fastify: 'route handler', nestjs: 'controller method, @Processor' },
  { layer: 'provider', express: 'service function', fastify: 'service function', nestjs: '@Injectable provider' },
]

function Setup() {
  return (
    <>
      <PageHead title="การเชื่อมต่อ" note="ติดตั้ง adapter ในแอป แล้วเลือกว่าจะเก็บ trace แบบไหนไว้" />
      <div className="space-y-4">
        <Install />
        <Card>
          <CardHead title="ชุด attribute กลาง (fw.layer)" note="แต่ละเฟรมเวิร์กเรียกชื่อต่างกัน adapter แปลงให้เป็นชั้นเดียวกันก่อนส่ง หน้าจอจึงไม่ต้องรู้จักเฟรมเวิร์ก" />
          <TableWrap>
            <thead><tr><th>fw.layer</th><th>Express</th><th>Fastify</th><th>NestJS</th></tr></thead>
            <tbody>{MAPPING.map((m) => <tr key={m.layer}><td><LayerTag layer={m.layer} /></td>{(['express', 'fastify', 'nestjs'] as const).map((f) => <td key={f} className={cx(m[f].startsWith('ไม่มี') && 'text-muted-foreground')}>{m[f]}</td>)}</tr>)}</tbody>
          </TableWrap>
        </Card>
        <Sampling />
      </div>
    </>
  )
}

function Install() {
  const [fw, setFw] = useState<Framework>('nestjs')
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(SNIPPETS[fw])
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // เบราว์เซอร์ไม่อนุญาตให้คัดลอก ผู้ใช้ยังเลือกข้อความเองได้
    }
  }
  return (
    <Card>
      <CardHead title="ติดตั้ง adapter" note="ตัวอย่างหน้าตา API ที่วางแผนไว้ แพ็กเกจยังไม่ได้เผยแพร่">
        <Segmented label="เฟรมเวิร์ก" value={fw} onChange={setFw} options={(['express', 'fastify', 'nestjs'] as const).map((f) => ({ value: f, label: FRAMEWORK_LABEL[f] }))} />
      </CardHead>
      <div className="relative px-4 pb-4">
        <pre className="bg-muted overflow-x-auto rounded-md p-4 font-mono text-[13px] leading-relaxed">{SNIPPETS[fw]}</pre>
        <button type="button" onClick={copy} className="border-border bg-card absolute top-2 right-6 inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs">
          {copied ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}{copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
        </button>
      </div>
    </Card>
  )
}

function Sampling() {
  const [p, setP] = useState(DEFAULT_POLICY)
  const { data } = useQuery(queries.sampling(p))
  const set = (patch: Partial<SamplingPolicy>) => setP((x) => ({ ...x, ...patch }))
  const parts = data && [
    { label: 'ล้มเหลว', n: data.errors, color: 'var(--critical)' },
    { label: 'ช้า', n: data.slow, color: 'var(--foreground)' },
    { label: 'สุ่มเก็บ', n: data.baseline, color: 'var(--primary)' },
    { label: 'ไม่เก็บ', n: data.dropped, color: 'var(--border)' },
  ]
  const kept = data ? data.total - data.dropped : 0
  return (
    <Card>
      <CardHead title="Tail-based sampling" note="รอให้ trace จบก่อนจึงตัดสินใจว่าจะเก็บหรือไม่ ลองปรับแล้วดูผลกับ trace จำลอง 24 ชั่วโมง" />
      <div className="grid gap-x-10 gap-y-5 px-4 pb-5 lg:grid-cols-2">
        <div className="space-y-5 [&_input[type=range]]:accent-primary [&_input[type=range]]:w-full [&_input[type=range]]:border-0 [&_input[type=range]]:px-0">
          <label className="flex items-center gap-2.5">
            <input type="checkbox" className="accent-primary size-4" checked={p.keepErrors} onChange={(e) => set({ keepErrors: e.target.checked })} />
            <span>เก็บทุก trace ที่ล้มเหลว</span>
          </label>
          <label className="block">
            <span className="flex justify-between">เก็บทุก trace ที่ช้ากว่า <strong className="font-semibold tabular-nums">{p.slowMs} ms</strong></span>
            <input type="range" min={50} max={2000} step={50} value={p.slowMs} onChange={(e) => set({ slowMs: Number(e.target.value) })} />
          </label>
          <label className="block">
            <span className="flex justify-between">สุ่มเก็บที่เหลือ <strong className="font-semibold tabular-nums">{p.baselinePercent}%</strong></span>
            <input type="range" min={0} max={100} step={1} value={p.baselinePercent} onChange={(e) => set({ baselinePercent: Number(e.target.value) })} />
          </label>
        </div>
        {!data || !parts ? <Loading rows={3} /> : (
          <div>
            <p className="text-[26px] leading-tight font-semibold">เก็บ {int(kept)} จาก {int(data.total)} trace</p>
            <p className="text-muted-foreground">ลดจำนวน trace ที่ต้องเก็บลง {((data.dropped / data.total) * 100).toFixed(0)}%</p>
            <div className="mt-3 flex h-5 gap-[2px]" role="img" aria-label={parts.map((x) => `${x.label} ${x.n}`).join(', ')}>
              {parts.filter((x) => x.n > 0).map((x) => <span key={x.label} className="min-w-[3px] rounded-[4px]" style={{ background: x.color, flex: `${x.n} 0 0` }} />)}
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {parts.map((x) => <div key={x.label}><dt className="text-muted-foreground flex items-center gap-1.5 text-[13px]"><span className="size-2.5 rounded-[3px]" style={{ background: x.color }} />{x.label}</dt><dd className="font-medium tabular-nums">{int(x.n)}</dd></div>)}
            </dl>
            <p className={cx('mt-3', data.errorsLost > 0 && 'text-critical-ink font-medium')}>
              {data.errorsLost > 0 ? `trace ที่ล้มเหลวหายไป ${int(data.errorsLost)} จาก ${int(data.errorsTotal)}` : `เก็บ trace ที่ล้มเหลวครบทั้ง ${int(data.errorsTotal)}`}
            </p>
          </div>
        )}
      </div>
    </Card>
  )
}
