export type Tool = 'log' | 'vitthas'

export type Task = {
  incident: string
  /** What the participant knows at the start, like a report from a customer. It does not hint at the cause. */
  symptom: string
}

/** For learning the tools before the clock starts. Not counted. */
export const PRACTICE: Task = {
  incident: 'coupon-details',
  symptom: 'Some customers get an error when they place an order',
}

/** Each set has one problem inside the service with the symptoms and one that comes from another service, so both are about as hard. */
export const TASK_SETS: Record<'A' | 'B', [Task, Task]> = {
  A: [
    {
      incident: 'order-history-items',
      symptom: 'Customers say the order history opens more slowly than before',
    },
    { incident: 'slow-payments', symptom: 'Customers say placing an order takes several seconds' },
  ],
  B: [
    { incident: 'hashed-sessions', symptom: 'Customers say every page about their orders became slower' },
    { incident: 'effective-prices', symptom: 'Customers say placing an order takes longer than it used to' },
  ],
}

export const STUDY_INCIDENTS = [PRACTICE, ...TASK_SETS.A, ...TASK_SETS.B].map(({ incident }) => incident)

/** Not finding it in time counts as this long. */
export const TIME_LIMIT_MS = 15 * 60_000

export type Assignment = Task & { tool: Tool }

/**
 * Everyone uses both tools on different problems, so they are compared with themselves without knowing the answers.
 * The first tool, the set and the order inside the set alternate and cover every combination every 8 participants.
 */
export function assignmentsOf(participant: number): Assignment[] {
  const index = participant - 1
  const order: Tool[] = index % 2 === 0 ? ['log', 'vitthas'] : ['vitthas', 'log']
  const sets = Math.floor(index / 2) % 2 === 0 ? [TASK_SETS.A, TASK_SETS.B] : [TASK_SETS.B, TASK_SETS.A]
  const reversed = Math.floor(index / 4) % 2 === 1
  return order.flatMap((tool, i) => {
    const tasks = reversed ? sets[i]!.toReversed() : sets[i]!
    return tasks.map((task) => ({ ...task, tool }))
  })
}
