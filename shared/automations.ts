import type { Audience, Person } from './types.ts'
/** When it happens. `n` is how many times, days or points, and `id` a quota, course, form or rank ('' for any). */
export type Trigger = { kind: 'quota' | 'inactive' | 'absent' | 'points' | 'course' | 'form' | 'ready' | 'rank' | 'joined'; n: number; id: string }
/** What it does. `id` is a type of sanction, a rank ('' for the next one) or a department. */
export type Action = { kind: 'message' | 'tell' | 'sanction' | 'propose' | 'task' | 'department' | 'note' | 'post'; id: string; text: string; days: number; roles: Audience }
export type Automation = { id: string; name: string; on: boolean; trigger: Trigger; roles: Audience; actions: Action[]; owner: Person | null; at: number; /** Why it stopped by itself. */ paused: string; runs: number; lastAt: number | null; failing: boolean }
export type AutomationRun = { person: Person; at: number; state: 'ok' | 'failed'; detail: string }
export const TRIGGERS_WITH_NUMBER: Trigger['kind'][] = ['quota', 'inactive', 'absent', 'points']
