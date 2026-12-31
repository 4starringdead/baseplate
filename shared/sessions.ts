import type { Extra } from './mini.ts'
import type { Person } from './types.ts'
/** How it went for someone with a spot. Empty: nobody knows, because the game was not sending activity. It counts as attended. */
export type Came = '' | 'came' | 'late' | 'absent' | 'excused'
export const CAME: Came[] = ['came', 'late', 'absent', 'excused']
export type Claim = { slot: string; person: Person; state: Came; /** Minutes seen in the game during the session. */ minutes: number | null; /** Who marked it by hand. */ by: string }
export type Repeat = { /** 0 is Monday. */ days: number[]; /** 1, every week. 2, every other week. */ every: number; /** Empty: it does not end. */ until: string }
export type Session = { id: string; typeId: string; title: string; start: number; minutes: number; extra?: Extra[]; host: Person; claims: Claim[]; waiting: { slot: string; person: Person }[]; repeat: Repeat | null; checked: boolean }
export type SessionTemplate = { id: string; name: string; typeId: string; title: string; minutes: number }
export type Attendance = { on: boolean; /** Minutes after the start from which someone is late. */ late: number; /** Percentage of the session someone has to be there. */ least: number }
export const DEFAULT_ATTENDANCE: Attendance = { on: true, late: 10, least: 30 }
