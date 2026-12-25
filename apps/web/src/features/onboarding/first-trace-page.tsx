import { useSuspenseQuery } from '@tanstack/react-query'
import { PageHeader, TextLink } from '~/components/page'
import { queries } from '~/lib/queries'
import { useProject } from '~/lib/scope'
import { ConnectGuide, Step } from './connect-guide'
import { FirstTrace } from './first-trace'

/** แสดงแทนทุกหน้าที่ต้องมีข้อมูล จนกว่าโปรเจกต์จะได้รับ trace แรก */
export function FirstTracePage() {
  const { name, slug } = useProject()
  const { data } = useSuspenseQuery(queries.connection(slug))
  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader
        title={`${name} ยังไม่มีข้อมูล`}
        note={
          <>
            ส่ง trace แรกเข้ามาเพื่อเริ่มใช้งาน ถ้าไม่ได้เก็บ API key ไว้ <TextLink to="/connect">สร้างใหม่ได้</TextLink>
          </>
        }
      />
      <ConnectGuide endpoint={data.endpoint}>
        <Step title="เรียก API ของแอปหนึ่งครั้ง">
          <FirstTrace project={slug} />
        </Step>
      </ConnectGuide>
    </div>
  )
}
