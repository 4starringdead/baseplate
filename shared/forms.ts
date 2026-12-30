// Questions, answers and grading. The browser and the server run exactly the same rules.
import type { Audience, Block, PageLook } from './types.ts'

export const QUESTION_TYPES = ['short', 'long', 'one', 'many', 'list', 'scale', 'number', 'date', 'link', 'agree', 'step'] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]
export type Question = {
  id: string; type: QuestionType; label: string; help?: string; required?: boolean
  options?: string[]
  /** Fewest and most characters, or the ends of a number or scale. */
  min?: number; max?: number
  /** Only appears when an earlier question has one of these answers. */
  showIf?: { id: string; values: string[] }
  /** Right answers and what they are worth. Never sent to whoever fills the form. */
  correct?: string[]; points?: number
}
export type FormSettings = {
  /** anyone and group ask people to sign in with Roblox. anonymous does not. */
  who: 'anyone' | 'group' | 'staff' | 'anonymous'
  audience: Audience
  once: boolean; cooldown: number; closes: string; max: number
  pass: number; autoDeny: boolean
  acceptRole: string; reviewers: Audience
  thanks: string; button: string
}
export const DEFAULT_FORM: FormSettings = { who: 'anyone', audience: [], once: false, cooldown: 0, closes: '', max: 0, pass: 0, autoDeny: false, acceptRole: '', reviewers: [], thanks: '', button: '' }
export type Form = { id: string; slug: string; name: string; open: boolean; fields: Question[]; settings: FormSettings; blocks: Block[]; look: PageLook }
export type Answers = Record<string, string | string[]>
export type Submission = {
  id: string; formId: string; person: { id: number; username: string; displayName: string; avatar: string } | null
  at: number; status: 'pending' | 'accepted' | 'denied'; score: number | null; total: number | null; up: number; down: number; myVote: number; role: string
}

const has = (a: string | string[] | undefined) => (Array.isArray(a) ? a.length > 0 : !!a?.trim())
const asList = (a: string | string[] | undefined) => (Array.isArray(a) ? a : a ? [a] : [])

/** Questions that apply given what has been answered so far. A hidden step hides everything inside it. */
export function visible(fields: Question[], answers: Answers): Question[] {
  const shown = new Set<string>()
  let step = true
  return fields.filter((f) => {
    const fits = !f.showIf || (shown.has(f.showIf.id) && asList(answers[f.showIf.id]).some((v) => f.showIf!.values.includes(v)))
    if (f.type === 'step') { step = fits; return fits }
    if (!step || !fits) return false
    shown.add(f.id)
    return true
  })
}

/** The questions split into screens. */
export function steps(fields: Question[]): { step?: Question; fields: Question[] }[] {
  const out: { step?: Question; fields: Question[] }[] = [{ fields: [] }]
  for (const f of fields) if (f.type === 'step') out.push({ step: f, fields: [] }); else out.at(-1)!.fields.push(f)
  return out.filter((s) => s.step || s.fields.length)
}

/** English sentence with what is wrong, or an empty string. */
export function problem(f: Question, a: string | string[] | undefined): string {
  if (f.type === 'step') return ''
  if (!has(a)) return f.required ? 'This question needs an answer.' : ''
  if (f.type === 'many') return Array.isArray(a) && a.every((x) => f.options?.includes(x)) && new Set(a).size === a.length ? '' : 'Choose one of the options.'
  if (typeof a !== 'string') return 'This answer is not valid.'
  const n = Number(a)
  switch (f.type) {
    case 'one': case 'list': return f.options?.includes(a) ? '' : 'Choose one of the options.'
    case 'agree': return a === 'yes' ? '' : 'This answer is not valid.'
    case 'scale': return Number.isInteger(n) && n >= (f.min ?? 1) && n <= (f.max ?? 5) ? '' : 'This answer is not valid.'
    case 'number': return !Number.isFinite(n) ? 'Write a number.' : f.min !== undefined && n < f.min ? 'The number is too low.' : f.max !== undefined && n > f.max ? 'The number is too high.' : ''
    case 'date': return /^\d{4}-\d\d-\d\d$/.test(a) && !isNaN(+new Date(a)) ? '' : 'Write a valid date.'
    case 'link': return /^https?:\/\/\S+\.\S+$/.test(a) && a.length < 1000 ? '' : 'Write a full address, starting with https://'
    default: return a.trim().length < (f.min ?? 0) ? 'The answer is too short.' : a.length > (f.max ?? (f.type === 'long' ? 5000 : 300)) ? 'The answer is too long.' : ''
  }
}

export function grade(fields: Question[], answers: Answers) {
  const graded = visible(fields, answers).filter((f) => f.correct?.length && f.points)
  if (!graded.length) return null
  let score = 0
  for (const f of graded) {
    const got = asList(answers[f.id]), right = f.correct!
    const same = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase()
    // Several right options mean "all of them" when many can be ticked, and "any of them" otherwise.
    if (f.type === 'many' ? got.length === right.length && got.every((g) => right.some((r) => same(g, r))) : got.some((g) => right.some((r) => same(g, r)))) score += f.points!
  }
  return { score, total: graded.reduce((a, f) => a + f.points!, 0) }
}

const q = (id: string, type: QuestionType, label: string, more: Partial<Question> = {}): Question => ({ id, type, label, required: type !== 'step', ...more })
export const FORM_STARTERS: { id: string; name: string; text: string; fields: Question[]; settings?: Partial<FormSettings> }[] = [
  { id: 'staff', name: 'Staff application', text: 'Tell us about you. We read every answer.', settings: { once: true }, fields: [
    q('zone', 'short', 'What time zone are you in?'), q('hours', 'one', 'How many hours a week can you play?', { options: ['Less than 3', '3 to 7', 'More than 7'] }),
    q('before', 'one', 'Have you been staff somewhere else?', { options: ['Yes', 'No'] }), q('where', 'long', 'Where, and what did you do there?', { showIf: { id: 'before', values: ['Yes'] } }),
    q('s2', 'step', 'About the job'), q('why', 'long', 'Why do you want to join?', { min: 60 }), q('angry', 'long', 'A guest is insulting people in the lobby. What do you do?', { min: 40 }), q('agree', 'agree', 'I have read the rules and I will follow them') ] },
  { id: 'exam', name: 'Exam', text: 'Answers are graded on their own.', settings: { cooldown: 1, pass: 2 }, fields: [
    q('q1', 'one', 'Someone is spamming the chat. What do you do first?', { options: ['Warn them', 'Kick them', 'Ignore it'], correct: ['Warn them'], points: 1 }),
    q('q2', 'many', 'What do you need before a session?', { options: ['Uniform', 'Co-host', 'A new avatar'], correct: ['Uniform', 'Co-host'], points: 2 }) ] },
  { id: 'appeal', name: 'Ban appeal', text: 'Explain what happened and why we should give you another chance.', settings: { cooldown: 14 }, fields: [
    q('when', 'date', 'When were you banned?', { required: false }), q('what', 'long', 'What happened?'), q('chance', 'long', 'Why should we lift the ban?') ] },
  { id: 'feedback', name: 'Feedback', text: 'Nobody will know who you are.', settings: { who: 'anonymous' }, fields: [q('rate', 'scale', 'How are we doing?', { min: 1, max: 5 }), q('more', 'long', 'What should we improve?', { required: false })] },
  { id: 'blank', name: 'Blank form', text: '', fields: [q('q1', 'short', 'Your question')] },
]
