import type { ReactNode } from 'react'
import { CodeBlock } from '~/components/code-block'
import { ConnectGuide, Step } from './connect-guide'
import { FirstTrace } from './first-trace'
import { isLocal, testCommand } from './snippets'
import { TrySample } from './try-sample'

type FirstConnectionProps = {
  organizationId: string
  project: string
  endpoint: string
  apiKey?: string
  keyHelp?: ReactNode
}

/** ต่อแอปแรกของโปรเจกต์ตั้งแต่วาง .env จนเห็น trace */
export function FirstConnection(props: FirstConnectionProps) {
  const { organizationId, project, endpoint, apiKey, keyHelp } = props
  return (
    <>
      <ConnectGuide endpoint={endpoint} apiKey={apiKey} keyHelp={keyHelp}>
        <Step title="เรียก API ของแอปหนึ่งครั้ง">
          <FirstTrace project={project} />
          <Troubleshooting endpoint={endpoint} apiKey={apiKey} />
        </Step>
      </ConnectGuide>
      <TrySample organizationId={organizationId} />
    </>
  )
}

function Troubleshooting({ endpoint, apiKey }: Pick<FirstConnectionProps, 'endpoint' | 'apiKey'>) {
  return (
    <details className="mt-3 text-[13px]">
      <summary className="w-fit cursor-pointer font-medium text-primary">เรียกแล้วแต่ trace ยังไม่มา</summary>
      <ol className="mt-3 list-decimal space-y-3 pl-5">
        <li>เปิดแอปใหม่หลังแก้ไฟล์ .env แล้วเรียก API อีกครั้ง trace ใช้เวลาไม่กี่วินาทีจึงมาถึง</li>
        <li>
          ดู log ของแอป บรรทัดที่ขึ้นต้นด้วย <code className="font-mono">[vitthas]</code> บอกสาเหตุเมื่อส่งไม่ได้
        </li>
        <li className="space-y-2">
          <p>รันคำสั่งนี้จากที่เดียวกับที่แอปรันอยู่ เพื่อดูว่าส่งถึงหรือไม่</p>
          <CodeBlock title="ทดสอบการเชื่อมต่อ" code={testCommand({ endpoint, apiKey })} />
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>ได้ 200 แปลว่าที่อยู่และ key ถูกต้อง ให้กลับไปดูข้อ 1 และ 2</li>
            <li>ได้ 401 แปลว่า key ผิด ให้คัดลอก .env ใหม่ทั้งไฟล์</li>
            <li>
              ต่อไม่ได้เลย แปลว่าแอปมองไม่เห็นที่อยู่นี้
              {isLocal(endpoint) && ' แอปที่รันใน Docker หรือเครื่องอื่นใช้ localhost ไม่ได้'}
            </li>
          </ul>
        </li>
      </ol>
    </details>
  )
}
