import { AnimatePresence, m } from 'motion/react'
import { useState } from 'react'
import { LayerTag } from '~/components/layers'
import { Section } from '~/components/page'
import { Segmented } from '~/components/segmented'
import { ToggleGroup, ToggleGroupItem } from '~/components/ui/toggle-group'
import { ALL_FRAMEWORKS, FRAMEWORKS, type Language } from '~/lib/frameworks'
import { useProject } from '~/lib/scope'
import type { Framework } from '~/schemas'
import { CodeBlock } from './code-block'
import { SNIPPETS, WORKERS_SNIPPETS } from './snippets'
import { nativeNames, STAGES } from './stages'

const BY_LANGUAGE = Object.groupBy(ALL_FRAMEWORKS, (f) => FRAMEWORKS[f].language) as Record<
  Language,
  Framework[]
>
const LANGUAGES = (Object.keys(BY_LANGUAGE) as Language[]).map((value) => ({ value, label: value }))

const RUNTIMES: { value: Runtime; label: string }[] = [
  { value: 'server', label: 'เซิร์ฟเวอร์' },
  { value: 'workers', label: 'Cloudflare Workers' },
]
type Runtime = 'server' | 'workers'

export function Install() {
  const { services } = useProject()
  const [framework, setFramework] = useState<Framework>(services[0].framework)
  const [runtime, setRuntime] = useState<Runtime>('server')
  const service = services.find((s) => s.framework === framework)?.id ?? 'my-service'
  const workers = WORKERS_SNIPPETS[framework]
  const { install, file, code } = (runtime === 'workers' && workers) || SNIPPETS[framework]
  const { label, language } = FRAMEWORKS[framework]
  return (
    <Section title="ติดตั้ง adapter" note="หน้าตา API ที่วางแผนไว้ แพ็กเกจยังไม่ได้เผยแพร่">
      <div className="mb-5 space-y-3">
        <div className="overflow-x-auto">
          <Segmented
            label="ภาษา"
            value={language}
            options={LANGUAGES}
            onChange={(next) => setFramework(BY_LANGUAGE[next][0])}
          />
        </div>
        <ToggleGroup
          aria-label={`เฟรมเวิร์กของ ${language}`}
          value={[framework]}
          onValueChange={([next]) => next && setFramework(next as Framework)}
          spacing={1}
          className="flex-wrap"
        >
          {BY_LANGUAGE[language].map((f) => (
            <ToggleGroupItem
              key={f}
              value={f}
              variant="outline"
              className="h-9 rounded-lg! px-3! aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {FRAMEWORKS[f].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {workers && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[13px] text-muted-foreground">รันบน</span>
            <Segmented label="รันบน" value={runtime} options={RUNTIMES} onChange={setRuntime} />
          </div>
        )}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={workers ? `${framework} ${runtime}` : framework}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
        >
          <div className="min-w-0 space-y-3">
            <CodeBlock title={framework === 'spring' ? 'build.gradle.kts' : 'Terminal'} code={install} />
            <CodeBlock title={file} code={code(service)} />
          </div>
          <div>
            <h3 className="font-semibold">สิ่งที่เห็นจาก {label} โดยไม่ต้องเขียนเพิ่ม</h3>
            <dl className="mt-2 divide-y border-y">
              {STAGES.map(({ layer, from }) => (
                <div key={layer} className="flex items-center justify-between gap-4 py-2.5">
                  <dt>
                    <LayerTag layer={layer} />
                  </dt>
                  <dd className="text-right font-medium">{nativeNames(framework, from)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </m.div>
      </AnimatePresence>
    </Section>
  )
}
