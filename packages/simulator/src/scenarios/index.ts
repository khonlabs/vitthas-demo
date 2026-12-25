import type { Scenario } from '../scenario'
import { phak } from './booking'
import { talad } from './shop'
import { kapao } from './wallet'

export const SCENARIOS: Scenario[] = [talad, kapao, phak]
