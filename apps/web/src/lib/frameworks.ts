import type { Project } from '@vitthas/contracts'
import { frameworkLabel } from '@vitthas/semantics'

/** The frameworks a project uses, without duplicates. */
export const frameworksOf = (project: Project) =>
  [...new Set(project.services.map((s) => frameworkLabel(s.framework)))].join(', ')
