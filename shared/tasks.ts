import type { Person } from './types.ts'
export type TaskStatus = 'todo' | 'doing' | 'done'
export type Task = {
  id: string; title: string; body: string
  /** A day, or empty. */
  due: string
  priority: 0 | 1 | 2
  status: TaskStatus
  people: Person[]
  team: { id: string; name: string; color: string } | null
  steps: { text: string; done: boolean }[]
  author: Person; at: number; doneAt: number | null
  mine: boolean
  /** Change the text, the people and the date, or delete it. */
  canEdit: boolean
  /** Move it and tick its steps. */
  canMove: boolean
  /** It is for a department and nobody has it yet. */
  canTake: boolean
}
