// The small forms of the dashboard (adding minutes, asking for time off...) and what each company changes in them.
import type { Question } from './forms.ts'

export const MINI_IDS = ['minutes', 'notice', 'session', 'post', 'history', 'promotion', 'sanction'] as const
export type MiniId = (typeof MINI_IDS)[number]
/** One of ours (its texts can change and some can be hidden) or, with q, a question added by the company. */
export type MiniField = { id: string; label?: string; help?: string; placeholder?: string; hidden?: boolean; required?: boolean; half?: boolean; options?: string[]; q?: Question }
/** A picture placed over the form or sticking out of it. Everything is a percentage of the width of the form, so it looks the same on a phone.
 * x is its center. y is how far its inner edge goes into the form from the side it hangs on. ratio is height / width. */
export type MiniPic = { id: string; url: string; side: 'top' | 'bottom'; x: number; y: number; w: number; ratio: number; turn: number; behind?: boolean; flip?: boolean }
/** Colors of the form itself. Empty means the ones of the dashboard. */
export type MiniFrame = { bg: string; ink: string; box: string; border: string; borderW: number; outline: string; outlineW: number; radius: number; font: string; space: number }
export const EMPTY_FRAME: MiniFrame = { bg: '', ink: '', box: '', border: '', borderW: 0, outline: '', outlineW: 0, radius: -1, font: '', space: 0 }
/** An empty text means the original one. */
export type MiniForm = { title: string; text: string; button: string; done: string; color: string; image: string; fields: MiniField[]; pics?: MiniPic[]; frame?: MiniFrame }
/** How much the pictures stick out of one side, to leave room for them. */
export const sticksOut = (pics: MiniPic[] = [], side: MiniPic['side']) => Math.min(90, Math.max(0, ...pics.filter((p) => p.side === side).map((p) => p.w * p.ratio - p.y)))
/** What someone answered, with the question as it was that day. */
export type Extra = { id: string; label: string; type: Question['type']; value: string | string[] }

type Own = { id: string; label: string; help?: string; placeholder?: string; half?: boolean; required?: boolean
  /** It is a text, so it can have an example, be optional, or become a list to choose from. */
  text?: boolean; hide?: boolean; fixed?: boolean; options?: string[] }
export const MINI: Record<MiniId, { name: string; where: string; title: string; button: string; done: string; fields: Own[] }> = {
  minutes: { name: 'Add minutes', where: 'Staff, activity and rankings', title: 'Add minutes', button: 'Add minutes', done: 'Minutes added', fields: [
    { id: 'people', label: 'Who' }, { id: 'quick', label: 'Quick amounts', hide: true, options: ['15', '30', '60', '120'] }, { id: 'minutes', label: 'Minutes', half: true }, { id: 'date', label: 'Date', half: true }, { id: 'note', label: 'Reason', placeholder: 'Event outside the game', text: true, hide: true }] },
  notice: { name: 'Request time off', where: 'Time off', title: 'Request time off', button: 'Send request', done: 'Request sent', fields: [
    { id: 'start', label: 'From', half: true }, { id: 'end', label: 'Until', half: true }, { id: 'reason', label: 'Reason', help: 'Only you and the reviewers can read it.', text: true, hide: true, required: true }] },
  session: { name: 'Schedule a session', where: 'Sessions', title: 'Schedule a session', button: 'Save session', done: 'Session saved', fields: [
    { id: 'template', label: 'Start from a template', hide: true }, { id: 'type', label: 'Type' }, { id: 'title', label: 'Title', help: 'Optional. The type is used if you leave it empty.', text: true, hide: true }, { id: 'date', label: 'Date', half: true }, { id: 'time', label: 'Time', half: true }, { id: 'length', label: 'Length in minutes' }, { id: 'repeat', label: 'Repeats', hide: true }] },
  post: { name: 'New post', where: 'Wall', title: 'New post', button: 'Publish', done: 'Published', fields: [
    { id: 'body', label: 'Your post', placeholder: 'What does the team need to know?', text: true, fixed: true }, { id: 'image', label: 'Image', hide: true }] },
  history: { name: 'Write in the history', where: 'The page of each person', title: 'Write in the history of {name}', button: 'Add to history', done: 'Saved', fields: [
    { id: 'kind', label: 'Type', hide: true }, { id: 'body', label: 'What happened', text: true, fixed: true, required: true }] },
  promotion: { name: 'Propose a rank', where: 'The page of each person', title: 'Propose a rank for {name}', button: 'Send proposal', done: 'Proposal sent', fields: [
    { id: 'rank', label: 'New rank' }, { id: 'reason', label: 'Why', placeholder: 'What they have done to earn it', text: true, hide: true, required: true }] },
  sanction: { name: 'Give a sanction', where: 'The page of each person', title: 'Sanction for {name}', button: 'Give sanction', done: 'Sanction given', fields: [
    { id: 'type', label: 'Type' }, { id: 'reason', label: 'What happened', text: true, fixed: true, required: true }] },
}
export const EMPTY_MINI: MiniForm = { title: '', text: '', button: '', done: '', color: '', image: '', fields: [] }

export type Ready = MiniField & { label: string; help: string; placeholder: string; required: boolean; half: boolean; options: string[]; own?: Own }
/** The form as it has to be shown: the company's changes over the original, in the company's order. */
export function ready(id: MiniId, saved: MiniForm | undefined, t: (s: string) => string): Omit<MiniForm, 'fields'> & { fields: Ready[] } {
  const base = MINI[id], v = saved ?? EMPTY_MINI, own = new Map(base.fields.map((f) => [f.id, f]))
  const list = [...v.fields.filter((f) => f.q || own.has(f.id)), ...base.fields.filter((f) => !v.fields.some((x) => x.id === f.id)).map((f): MiniField => ({ id: f.id }))]
  return { ...v, title: v.title || t(base.title), button: v.button || t(base.button), done: v.done || t(base.done), fields: list.map((f): Ready => {
    if (f.q) return { ...f, label: f.q.label, help: f.q.help ?? '', placeholder: '', required: !!f.q.required, half: !!f.half, options: f.q.options ?? [] }
    const o = own.get(f.id)!
    return { ...f, own: o, label: f.label || t(o.label), help: f.help ?? (o.help ? t(o.help) : ''), placeholder: f.placeholder ?? (o.placeholder ? t(o.placeholder) : ''), hidden: !!o.hide && !!f.hidden, required: f.required ?? !!o.required, half: f.half ?? !!o.half, options: f.options ?? o.options ?? [] }
  }) }
}
