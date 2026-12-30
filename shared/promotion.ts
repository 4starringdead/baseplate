// What someone needs before going up to a rank. Each company decides it rank by rank. A 0 or an empty text means it isn't asked.
export type Requirement = {
  /** The ranks people come from. Someone in one of these sees this rank as their next one. */
  from: string[]
  /** All of these count from the day they got the rank they have. */
  minutes: number; days: number; hosted: number; attended: number
  /** Weeks or months in a row, just before the current one, with every quota met. */
  quotas: number
  /** No active sanctions. */
  clean: boolean
  /** A form that has to have been accepted, like an exam. */
  form: string
  /** Courses they have to have passed. */
  courses?: string[]
  /** Nobody can propose them until everything is met, except the owner. */
  strict: boolean
}
export type Promotion = Record<string, Requirement>
export type Check = { key: 'minutes' | 'days' | 'hosted' | 'attended' | 'quotas' | 'clean' | 'form' | 'courses'; value: number; target: number; met: boolean; /** The name of the form, or the courses still missing. */ name?: string }
export type Next = { roleId: string; role: string; since: number; /** False while we only have a guess of when they got their rank. */ known: boolean; checks: Check[]; ready: boolean; strict: boolean }
export const emptyRequirement = (from: string[] = []): Requirement => ({ from, minutes: 0, days: 0, hosted: 0, attended: 0, quotas: 0, clean: false, form: '', courses: [], strict: false })
export const asksNothing = (r: Requirement) => !r.minutes && !r.days && !r.hosted && !r.attended && !r.quotas && !r.clean && !r.form && !r.courses?.length
