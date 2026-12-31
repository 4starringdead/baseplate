/** What needs this person, soonest and most important first. */
export type TodayItem =
  | { kind: 'session'; id: string; at: number; minutes: number; title: string; typeId: string; host: boolean; slot: string }
  | { kind: 'task'; id: string; title: string; due: string; late: boolean; priority: number }
  | { kind: 'sign'; id: string; title: string }
  | { kind: 'course'; id: string; title: string; done: number; total: number }
  | { kind: 'quota'; id: string; title: string; metric: string; value: number; target: number; endsAt: number }
  | { kind: 'notices' | 'proposals' | 'marks' | 'cases'; id: string; n: number; who: string }
  | { kind: 'form'; id: string; title: string; n: number }
export type Today = { items: TodayItem[]; /** What waits in each section, by its template, for the menu. */ counts: Record<string, number> }
