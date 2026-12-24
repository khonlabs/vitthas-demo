import { phak } from './booking'
import { songwai } from './delivery'
import { rian } from './learning'
import { khao } from './news'
import { talad } from './shop'
import type { ProjectDef } from './types'
import { kapao } from './wallet'

export const PROJECTS: ProjectDef[] = [talad, kapao, phak, rian, songwai, khao]

export const findProject = (id: string) => PROJECTS.find((p) => p.id === id)
