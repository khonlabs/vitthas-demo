/** These steps are only sent when they take 1 ms or longer, so they may or may not appear */
const BY_CHANCE = /^ +(pipe \w+Parser|request write response)$/

/** The steps of a trace that are there every time, however slow the machine is */
export const always = (outline: string[]) => outline.filter((line) => !BY_CHANCE.test(line))
