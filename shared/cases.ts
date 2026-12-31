import type { Audience, Person } from './types.ts'
/** What people can write about. `about`: nothing, someone in the team or a player of the game. */
export type CaseKind = { id: string; name: string; text: string; color: string; about: '' | 'staff' | 'player'; anonymous: boolean; /** Which of the people who attend to cases get it. Empty: all of them. */ readers: Audience }
export type CaseStatus = 'open' | 'answered' | 'closed'
export type Case = { id: string; number: number; kind: string; title: string; status: CaseStatus; /** Null when it is anonymous. */ author: Person | null; mine: boolean; about: Person | null; player: string; assignee: Person | null; at: number; updated: number; canAttend: boolean }
export type CasePost = { id: string; /** Null: the person who wrote the case, without a name. */ person: Person | null; fromAuthor: boolean; inside: boolean; /** Something that happened: closed, open again, or who has it now. */ event: string; body: string; at: number }
export type FullCase = Case & { posts: CasePost[]; readers: Person[] }
export const defaultKinds = (es: boolean): CaseKind[] => [
  { id: 'question', name: es ? 'Pregunta' : 'Question', text: '', color: '#0D69AC', about: '', anonymous: false, readers: [] },
  { id: 'complaint', name: es ? 'Queja sobre alguien del equipo' : 'Complaint about someone in the team', text: es ? 'Cuenta qué pasó y cuándo. La persona de la que hablas no podrá leerlo.' : 'Say what happened and when. The person you write about can’t read it.', color: '#C4281C', about: 'staff', anonymous: true, readers: [] },
  { id: 'player', name: es ? 'Reporte de un jugador' : 'Report a player', text: es ? 'Añade un enlace a un vídeo o una captura si lo tienes.' : 'Add a link to a video or a screenshot if you have one.', color: '#B8860B', about: 'player', anonymous: false, readers: [] },
  { id: 'idea', name: es ? 'Sugerencia' : 'Suggestion', text: '', color: '#287F47', about: '', anonymous: true, readers: [] },
]
