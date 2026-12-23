import { AnimatePresence, m } from 'motion/react'
import { useState } from 'react'
import { LayerTag } from '~/components/layers'
import { Section } from '~/components/page'
import { ToggleGroup, ToggleGroupItem } from '~/components/ui/toggle-group'
import { FRAMEWORKS, type Language } from '~/lib/frameworks'
import { useProject } from '~/lib/scope'
import type { Framework } from '~/schemas'
import { CodeBlock } from './code-block'
import { SNIPPETS } from './snippets'
import { nativeNames, STAGES } from './stages'

const BY_LANGUAGE = Object.groupBy(
  Object.keys(FRAMEWORKS) as Framework[],
  (f) => FRAMEWORKS[f].language,
) as Record<Language, Framework[]>

export function Install() {
  const { services } = useProject()
  const [framework, setFramework] = useState<Framework>(services[0].framework)
  const service = services.find((s) => s.framework === framework)?.id ?? 'my-service'
  const { install, file, code } = SNIPPETS[framework]
  const { label } = FRAMEWORKS[framework]
  return (
    <Section title="ติดตั้ง adapter" note="หน้าตา API ที่วางแผนไว้ แพ็กเกจยังไม่ได้เผยแพร่">
      <div className="mb-5 flex flex-wrap gap-x-8 gap-y-3">
        {Object.entries(BY_LANGUAGE).map(([language, options]) => (
          <div key={language}>
            <p className="mb-1 text-[13px] text-muted-foreground">{language}</p>
            <ToggleGroup
              aria-label={`เฟรมเวิร์กของ ${language}`}
              value={[framework]}
              onValueChange={([next]) => next && setFramework(next as Framework)}
              spacing={1}
              className="flex-wrap"
            >
              {options.map((f) => (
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
          </div>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={framework}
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
