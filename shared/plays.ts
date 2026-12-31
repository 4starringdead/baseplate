import type { Extra } from './mini.ts'
export type Play = { id: string; start: number; end: number; /** 'manual' for the minutes someone added by hand. */ job: string; note: string; author: string | null; place: string; game: string; extra: Extra[] }
export type PlayedGame = { /** Empty: from before games were told apart. */ place: string; name: string; minutes: number; visits: number; last: number }
export type Plays = { minutes: number; visits: number; longest: number; games: PlayedGame[]; list: Play[]; /** Ask again with this to get older ones. */ next: string }
