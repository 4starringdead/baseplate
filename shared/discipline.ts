// Sanctions: each company decides which kinds there are and when a person has had too many.
export type SanctionType = {
  id: string; name: string; color: string
  /** What it adds until it expires. */
  points: number
  /** Days until it stops counting. 0 is never. */
  days: number
  /** Days without being able to enter the dashboard. 0 is none. */
  suspends: number
}
/** At `limit` points whoever gives sanctions is told. 0 turns it off. `show` lets the person read theirs and answer. */
export type Discipline = { types: SanctionType[]; limit: number; show: boolean }
export const defaultDiscipline = (es: boolean): Discipline => ({ limit: 3, show: true, types: [
  { id: 'warning', name: es ? 'Aviso' : 'Warning', color: '#B7791F', points: 1, days: 30, suspends: 0 },
  { id: 'serious', name: es ? 'Falta grave' : 'Serious warning', color: '#C4281C', points: 2, days: 60, suspends: 0 },
  { id: 'suspension', name: es ? 'Suspensión' : 'Suspension', color: '#6B327C', points: 2, days: 60, suspends: 7 },
] })
