// The small forms: saving what a company changes in them, and checking what people answer.
import type { Hono } from 'hono'
import { problem, visible, type Answers } from '../shared/forms.ts'
import { MINI, MINI_IDS, ready, type Extra, type MiniField, type MiniForm, type MiniId, type MiniPic } from '../shared/mini.ts'
import { get, run } from './db.ts'
import { questions } from './forms.ts'
import { color, fail, font, int, list, oneOf, safeUrl, str } from './input.ts'
import { audit, need, type Env } from './workspace.ts'

export const readMini = (row: any): Partial<Record<MiniId, MiniForm>> => JSON.parse(row.dialogs)

const tint = (v: unknown) => (v ? color(v) : ''), near = (v: unknown, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, Math.round(v * 10000) / 10000)) : fail('The size is not valid.'))
function check(id: MiniId, v: any): MiniForm {
  const own = new Map(MINI[id].fields.map((f) => [f.id, f])), sent = list(v?.fields ?? [], 'Fields', 40), seen = new Set<string>()
  const mine = sent.filter((f) => f?.q).map((f) => f.q), asked = new Map((mine.length ? questions(mine) : []).map((q) => [q.id, q]))
  return {
    title: str(v.title ?? '', 'Title', 120, 0), text: str(v.text ?? '', 'Text', 2000, 0), button: str(v.button ?? '', 'Button', 40, 0), done: str(v.done ?? '', 'Text', 120, 0),
    color: v.color ? color(v.color) : '', image: safeUrl(v.image ?? ''),
    ...(v.pics?.length ? { pics: list(v.pics, 'Images', 12).map((p: any, i): MiniPic => ({ id: str(p.id ?? String(i), 'Image', 40), url: safeUrl(p.url) || fail('Choose an image.'), side: oneOf(p.side, ['top', 'bottom'], 'Side'), x: near(p.x, -40, 140), y: near(p.y, -60, 200), w: near(p.w, 3, 200), ratio: near(p.ratio, 0.05, 10), turn: near(p.turn, -180, 180), ...(p.behind ? { behind: true } : {}), ...(p.flip ? { flip: true } : {}) })) } : {}),
    ...(v.frame ? { frame: { bg: tint(v.frame.bg), ink: tint(v.frame.ink), box: tint(v.frame.box), border: tint(v.frame.border), borderW: near(v.frame.borderW, 0, 16), outline: tint(v.frame.outline), outlineW: near(v.frame.outlineW, 0, 16), radius: near(v.frame.radius, -1, 60), font: v.frame.font ? font(v.frame.font) : '', space: near(v.frame.space, 0, 60) } } : {}),
    fields: sent.map((f): MiniField => {
      const key = str(f.q ? f.q.id : f.id, 'Field', 40), o = own.get(key)
      if (seen.has(key)) fail('Two fields share the same id.')
      seen.add(key)
      if (f.q) { const q = asked.get(key)!; if (o || q.type === 'step') fail('That field is not valid.'); return { id: key, half: !!f.half, q } }
      if (!o) return fail('That field is not valid.')
      const text = (k: 'label' | 'help' | 'placeholder', max: number) => (typeof f[k] === 'string' ? { [k]: str(f[k], 'Text', max, 0) } : {})
      return { id: key, ...text('label', 120), ...text('help', 400), ...text('placeholder', 200), ...(o.hide && f.hidden ? { hidden: true } : {}), ...(o.text && !o.fixed && typeof f.required === 'boolean' ? { required: f.required } : {}), ...(typeof f.half === 'boolean' ? { half: f.half } : {}),
        ...(Array.isArray(f.options) && (o.text || o.options) ? { options: id === 'minutes' && key === 'quick' ? [...new Set(list(f.options, 'Options', 12).map((x) => String(int(x, 'Minutes', 1, 1440))))] : [...new Set(list(f.options, 'Options', 40).map((x) => str(x, 'Option', 200)))] } : {}) }
    }),
  }
}

const now = (wid: string, id: MiniId) => ready(id, readMini(get('SELECT dialogs FROM workspaces WHERE id=?', wid))[id], (s) => s)
/** One of our texts, with the rules the company gave it. */
export function miniText(wid: string, id: MiniId, field: string, v: unknown, name: string, max: number): string {
  const f = now(wid, id).fields.find((x) => x.id === field)!
  if (f.hidden) return ''
  const s = str(v ?? '', name, max, f.required ? 1 : 0)
  const options = f.options ?? []
  return s && options.length && !options.includes(s) ? fail('Choose one of the options.') : s
}
/** The answers to the company's own questions, ready to be stored. */
export function miniExtra(wid: string, id: MiniId, sent: unknown): string {
  const answers = (typeof sent === 'object' && sent && !Array.isArray(sent) ? sent : {}) as Answers, out: Extra[] = []
  for (const q of visible(now(wid, id).fields.flatMap((f) => (f.q ? [f.q] : [])), answers)) {
    const wrong = problem(q, answers[q.id]), a = answers[q.id]
    if (wrong) fail(wrong)
    if (Array.isArray(a) ? a.length : a?.trim()) out.push({ id: q.id, label: q.label, type: q.type, value: Array.isArray(a) ? a : a.trim() })
  }
  return JSON.stringify(out)
}

export function miniRoutes(ws: Hono<Env>) {
  ws.put('/dialogs/:id', async (c) => {
    need(c, 'forms.manage')
    const id = oneOf(c.req.param('id'), MINI_IDS, 'Form'), v = await c.req.json(), wid = c.get('w').id, form = v.form === null ? null : check(id, v.form)
    const { [id]: _, ...rest } = readMini(get('SELECT dialogs FROM workspaces WHERE id=?', wid))
    run('UPDATE workspaces SET dialogs=? WHERE id=?', JSON.stringify(form ? { ...rest, [id]: form } : rest), wid)
    audit(c, 'Edited a small form', MINI[id].name)
    return c.json({ ok: true })
  })
}
