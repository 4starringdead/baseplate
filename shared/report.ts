import type { Person } from './types.ts'
export type Report = {
  /** Monday and Sunday of that week. */
  from: string; to: string; /** Weeks from the current one: 0, -1, -2… */ shift: number; running: boolean
  minutes: number; minutesBefore: number; active: number; people: number; sessions: number; sessionsBefore: number; claims: number; /** Who had a spot and did not come. */ absent: { person: Person; n: number }[]
  days: number[]
  quotas: { name: string; done: number; total: number; missed: Person[] }[]
  top: { person: Person; minutes: number }[]; hosts: { person: Person; n: number }[]; idle: Person[]; away: number
  joined: Person[]; ranks: { person: Person; text: string }[]; courses: { person: Person; name: string }[]; tasks: number
  /** Null for whoever can't read sanctions. */
  sanctions: { person: Person; name: string }[] | null
}
