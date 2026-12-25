import { createApp } from './app'
import { connectContext } from './context'

/** แอปที่ต่อฐานข้อมูลจริง ห้าม import จากโค้ดที่รันใน browser */
export const app = createApp(await connectContext())
