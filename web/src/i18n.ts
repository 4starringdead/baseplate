// English is the source text. Every other language is one JSON file keyed by the English sentence.

export const LANGUAGES = { en: 'English', es: 'Español' } as const
export type Lang = keyof typeof LANGUAGES
const DICTS: Record<Lang, Record<string, string>> = { en: {}, es: {} }
const FILES: Partial<Record<Lang, () => Promise<{ default: Record<string, string> }>>> = { es: () => import('./es.json') }
/** Each language is downloaded only by those who read it. */
export async function loadLang(l: Lang) { if (FILES[l] && !Object.keys(DICTS[l]).length) DICTS[l] = (await FILES[l]!()).default }

let lang: Lang = navigator.language.startsWith('es') ? 'es' : 'en'
export const getLang = () => lang
export const setLang = (l: Lang) => { lang = l; document.documentElement.lang = l }

/** Sentences rewritten by the company. They win over any language. */
let words: Record<string, string> = {}
export const setWords = (w: Record<string, string>) => { words = w }
export const sentences = () => Object.keys(DICTS.es)
export const original = (s: string) => DICTS[lang][s] ?? s

type Vars = Record<string, string | number>
const fill = (s: string, v?: Vars) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s)
export const t = (s: string, v?: Vars) => fill(words[s] ?? DICTS[lang][s] ?? s, v)

/** Server messages carry names and numbers inside, so they are matched against the sentence with its gaps. */
export function tServer(msg: string) {
  const d = DICTS[lang]
  if (words[msg] || d[msg] || lang === 'en') return t(msg)
  for (const key of Object.keys(d)) {
    if (!/\{\d\}/.test(key)) continue
    const m = msg.match(new RegExp('^' + key.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '(.+)') + '$'))
    if (m) return fill(d[key], Object.fromEntries(m.slice(1).map((x, i) => [i, d[x] ?? x])))
  }
  return msg
}

const fmt = (o: Intl.DateTimeFormatOptions) => (d: number | Date) => new Intl.DateTimeFormat(lang, o).format(d)
export const longDate = fmt({ weekday: 'long', day: 'numeric', month: 'long' })
export const shortDate = fmt({ day: 'numeric', month: 'short' })
export const clock = fmt({ hour: '2-digit', minute: '2-digit' })
/** Calendar days ("2026-03-01") have no time zone. */
export const isoDate = (s: string) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
export function ago(at: number) {
  const s = (at - Date.now()) / 1000, f = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (Math.abs(s) < 3600) return f.format(Math.round(s / 60), 'minute')
  if (Math.abs(s) < 86400) return f.format(Math.round(s / 3600), 'hour')
  return Math.abs(s) < 604800 ? f.format(Math.round(s / 86400), 'day') : shortDate(at)
}
export const duration = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`)
export const number = (n: number) => new Intl.NumberFormat(lang).format(n)
export const fullDate = (s: string) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'))
/** How long it has been since a day: "3 months", "2 years". */
export function since(s: string) {
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(s)) / 86400_000)), [n, unit] = days < 31 ? [days, 'day'] : days < 365 ? [Math.floor(days / 30.44), 'month'] : [Math.floor(days / 365.25), 'year']
  return new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: 'long' }).format(Math.max(n as number, unit === 'day' ? 0 : 1))
}
/** "03-21" as 21 March. */
export const monthDay = (s: string) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`2024-${s}T00:00:00Z`))
