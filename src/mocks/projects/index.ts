import { phak } from './booking'
import { talad } from './shop'
import type { ProjectDef } from './types'
import { kapao } from './wallet'

export const PROJECTS: ProjectDef[] = [talad, kapao, phak]

export const findProject = (id: string) => PROJECTS.find((p) => p.id === id)
