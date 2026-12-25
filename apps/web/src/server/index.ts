import { createApp } from './app'
import { connectContext } from './context'

/** The app connected to real databases. Never import it from code that runs in the browser. */
export const app = createApp(await connectContext())
