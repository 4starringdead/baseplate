import type { Extra } from './mini.ts'
/** From the moment someone enters the game until they leave. */
export type Stay = { id: string; start: number; end: number; /** Still in the game. */ live: boolean; /** How much of it counts for quotas: all of it but the time away from the keyboard. */ counts: number; game: string; /** Minutes someone added by hand: they were not measured in the game. */ byHand: boolean; note: string; author: string | null; extra: Extra[] }
export type Stays = { inGame: number; counts: number; times: number; /** After how many minutes without doing anything time stops counting. 0: never. */ afk: number; quotas: { id: string; name: string; value: number; target: number; endsAt: number }[]; list: Stay[]; /** Ask again with this to get older ones. */ next: string }
