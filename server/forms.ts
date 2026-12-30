// Forms: the public side (read and send) and the staff side (build, review and decide).
import { trackRanks } from './promotion.ts'
import { Hono, type Context } from 'hono'
import { DEFAULT_FORM, FORM_STARTERS, grade, problem, QUESTION_TYPES, visible, type Answers, type Form, type FormSettings, type Question } from '../shared/forms.ts'
import { all, DEMO, get, newId, run, tx } from './db.ts'
import { fits, readRoles } from './access.ts'
import { currentUser, limit } from './auth.ts'
import { blocks, date, fail, ids, int, list, oneOf, pageLook, str } from './input.ts'
import { changed, tell } from './live.ts'
import * as roblox from './roblox.ts'
import { audit, can, chosen, membership, need, notify, readWorkspace, secrets, staff, type Ctx, type Env } from './workspace.ts'

const DAY = 86400_000
const readForm = (r: any): Form => ({ id: r.id, slug: r.slug, name: r.name, open: !!r.open, fields: JSON.parse(r.fields), settings: { ...DEFAULT_FORM, ...JSON.parse(r.settings) }, blocks: JSON.parse(r.blocks), look: JSON.parse(r.look) })
/** Questions without the right answers. */
const clean = (fields: Question[]) => fields.map(({ correct, points, ...f }) => f)

// ---------- Checking what the builder sends ----------
export function questions(v: unknown): Question[] {
  const seen = new Set<string>()
  const out = list(v, 'Questions', 120).map((f: any): Question => {
    const id = str(f?.id, 'Question', 40), type = oneOf(f.type, QUESTION_TYPES, 'Question type')
    if (seen.has(id)) fail('Two questions share the same id.')
    const choice = type === 'one' || type === 'many' || type === 'list'
    const q: Question = { id, type, label: str(f.label, 'Question', 400), required: type !== 'step' && !!f.required }
    if (f.help) q.help = str(f.help, 'Help', 2000, 0)
    if (choice) { q.options = [...new Set(list(f.options ?? [], 'Options', 60).map((o) => str(o, 'Option', 200)))]; if (!q.options.length) fail('Every question with options needs at least one.') }
    if (typeof f.min === 'number') q.min = int(f.min, 'Minimum', -1e9, 1e9)
    if (typeof f.max === 'number') q.max = int(f.max, 'Maximum', -1e9, 1e9)
    if (q.min !== undefined && q.max !== undefined && q.min > q.max) fail('The minimum is higher than the maximum.')
    if (type === 'scale') { q.min = Math.max(0, q.min ?? 1); q.max = Math.min(10, q.max ?? 5) }
    if (type === 'long' || type === 'short') { if (q.max !== undefined) q.max = Math.min(q.max, 10_000) }
    if (f.showIf?.id) { if (!seen.has(f.showIf.id)) fail('A condition can only look at an earlier question.'); q.showIf = { id: f.showIf.id, values: list(f.showIf.values, 'Condition', 60).map((x) => str(x, 'Condition', 200)) } }
    if (f.correct?.length) { q.correct = list(f.correct, 'Right answer', 60).map((x) => str(x, 'Right answer', 300)); q.points = int(f.points ?? 1, 'Points', 0, 1000) }
    if (choice && q.correct?.some((x) => !q.options!.includes(x))) q.correct = q.correct.filter((x) => q.options!.includes(x))
    if (type !== 'step') seen.add(id)
    return q
  })
  if (!out.some((f) => f.type !== 'step')) fail('Add at least one question.')
  return out
}
function settings(c: Ctx, v: any, old: FormSettings): FormSettings {
  const s = { ...DEFAULT_FORM, ...v }, me = c.get('me')
  const acceptRole = s.acceptRole ? String(s.acceptRole) : ''
  if (acceptRole && acceptRole !== old.acceptRole) {
    const role = readRoles(c.get('w').id).find((r) => r.id === acceptRole) ?? fail('That rank does not exist.', 404)
    if (!can(c, 'staff.rank') || role.rank > me.maxRank) fail('You can not give a rank that high.', 403)
  }
  return {
    who: oneOf(s.who, ['anyone', 'group', 'staff', 'anonymous'], 'Who can answer'), audience: ids(s.audience), once: !!s.once, cooldown: int(s.cooldown, 'Days', 0, 3650), closes: s.closes ? date(s.closes, 'Closing date') : '',
    max: int(s.max, 'Maximum', 0, 100_000), pass: int(s.pass, 'Points', 0, 100_000), autoDeny: !!s.autoDeny, acceptRole, reviewers: ids(s.reviewers), thanks: str(s.thanks, 'Text', 1000, 0), button: str(s.button, 'Text', 40, 0),
  }
}
const PUBLIC_BLOCKS = ['text', 'image', 'shape', 'button', 'icon', 'video', 'form']

// ---------- Public side ----------
export const publicForms = new Hono()
function find(c: Context) {
  const row = get('SELECT * FROM workspaces WHERE id=?', c.req.param('wid') ?? ''), r = row && get('SELECT * FROM forms WHERE wid=? AND (slug=? OR id=?)', row.id, c.req.param('slug') ?? '', c.req.param('slug') ?? '')
  return r ? { w: readWorkspace(row), form: readForm(r) } : fail('That form does not exist.', 404)
}
/** Why this person can't answer now, or an empty string. */
async function blocked(w: ReturnType<typeof readWorkspace>, form: Form, user: ReturnType<typeof currentUser>): Promise<string> {
  const s = form.settings, today = new Date().toISOString().slice(0, 10)
  if (!form.open || (s.closes && s.closes < today)) return 'This form is closed.'
  if (s.max && get('SELECT COUNT(*) n FROM submissions WHERE form_id=?', form.id)!.n >= s.max) return 'This form is full.'
  if (s.who === 'anonymous') return ''
  if (!user) return 'signin'
  if (s.who === 'staff') { const me = membership(w, user); if (!me.perms.has('access') || !fits(me.tokens, s.audience)) return 'This form is only for part of the team.' }
  if (s.who === 'group') {
    const held: string[] = DEMO ? JSON.parse(get('SELECT roles FROM members WHERE wid=? AND user_id=?', w.id, user.id)?.roles ?? '[]') : await roblox.userRoles(user.id, w.groupId)
    if (!held.length) return 'Join our Roblox group first, then come back.'
  }
  const last = get('SELECT at, status FROM submissions WHERE form_id=? AND user_id=? ORDER BY at DESC LIMIT 1', form.id, user.id)
  if (last?.status === 'pending') return 'You have already answered. We will review it soon.'
  if (last && s.once) return 'You have already answered this form.'
  if (last && s.cooldown && last.at + s.cooldown * DAY > Date.now()) return 'You have to wait before answering again.'
  return ''
}
publicForms.get('/:wid/:slug', async (c) => {
  limit(c, 'form', 60)
  const { w, form } = find(c), user = currentUser(c), staff = user && membership(w, user).perms.has('access')
  // A form for the team doesn't even show its name to the rest.
  if (form.settings.who === 'staff' && user && !staff) fail('That form does not exist.', 404)
  const why = await blocked(w, form, user), hide = form.settings.who === 'staff' && !staff
  return c.json({
    company: { id: w.id, name: w.name, theme: { ...w.theme, css: '' }, fonts: w.fonts, language: w.language },
    form: hide ? null : { id: form.id, slug: form.slug, name: form.name, fields: clean(form.fields), blocks: form.blocks.filter((b) => PUBLIC_BLOCKS.includes(b.type)), look: form.look, button: form.settings.button, thanks: form.settings.thanks, anonymous: form.settings.who === 'anonymous' },
    why, user,
    mine: user && form.settings.who !== 'anonymous' ? all('SELECT id, status, reply, at FROM submissions WHERE form_id=? AND user_id=? ORDER BY at DESC LIMIT 5', form.id, user.id) : [],
  })
})
publicForms.post('/:wid/:slug', async (c) => {
  limit(c, 'answer', 15)
  if (c.req.header('x-view-as')) fail('You are seeing the dashboard as someone else. Go back to yourself to change things.', 403)
  const { w, form } = find(c), user = currentUser(c), why = await blocked(w, form, user)
  if (why) fail(why === 'signin' ? 'Sign in first.' : why, 403)
  const sent = (await c.req.json()).answers ?? {}, answers: Answers = {}
  for (const f of visible(form.fields, sent)) {
    if (f.type === 'step') continue
    const wrong = problem(f, sent[f.id])
    if (wrong) fail(wrong)
    const a = sent[f.id]
    if (Array.isArray(a) ? a.length : a?.trim()) answers[f.id] = Array.isArray(a) ? a : a.trim()
  }
  const mark = grade(form.fields, answers), s = form.settings, low = !!mark && s.autoDeny && mark.score < s.pass, id = newId()
  tx(() => {
    // Checked again inside the transaction, so two quick clicks don't send two.
    if (user && s.who !== 'anonymous' && get("SELECT 1 FROM submissions WHERE form_id=? AND user_id=? AND (status='pending' OR ?)", form.id, user.id, +s.once)) fail('You have already answered this form.', 409)
    run('INSERT INTO submissions(id,form_id,user_id,fields,answers,score,total,status,at,decided_at) VALUES(?,?,?,?,?,?,?,?,?,?)', id, form.id, s.who === 'anonymous' ? null : user!.id, JSON.stringify(form.fields), JSON.stringify(answers), mark?.score ?? null, mark?.total ?? null, low ? 'denied' : 'pending', Date.now(), low ? Date.now() : null)
  })
  changed(w.id, 'forms')
  tell(w.id, staff(w.id).filter((p) => p.can('forms.review') || (s.reviewers.length > 0 && fits(p.tokens, s.reviewers))).map((p) => p.id), 'answer', { form: form.name, who: s.who === 'anonymous' ? '' : user!.displayName }, `form:${form.id}`, user?.id)
  notify(w, form.name, s.who === 'anonymous' ? '•' : `${user!.displayName} (@${user!.username})${mark ? ` ${mark.score}/${mark.total}` : ''}`)
  return c.json({ ok: true })
})

// ---------- Staff side ----------
const manages = (c: Ctx) => can(c, 'forms.manage')
const reviews = (c: Ctx, f: Form) => can(c, 'forms.review') || chosen(c, f.settings.reviewers)
const person = (r: any) => (r.user_id ? { id: r.user_id, username: r.username, displayName: r.display_name, avatar: r.avatar } : null)

export function staffForms(ws: Hono<Env>) {
  const form = (c: Ctx) => { const r = get('SELECT * FROM forms WHERE id=? AND wid=?', c.req.param('fid')!, c.get('w').id); return r ? readForm(r) : fail('That form does not exist.', 404) }
  const slug = (wid: string, name: string, own = '') => {
    const base = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'form'
    for (let i = 1; ; i++) { const s = i === 1 ? base : `${base}-${i}`; if (!get('SELECT 1 FROM forms WHERE wid=? AND slug=? AND id<>?', wid, s, own)) return s }
  }

  ws.get('/forms', (c) => c.json(all('SELECT * FROM forms WHERE wid=? ORDER BY at DESC', c.get('w').id).map(readForm).flatMap((f) => {
    const review = reviews(c, f), fill = f.open && (f.settings.who !== 'staff' || fits(c.get('me').tokens, f.settings.audience))
    if (!manages(c) && !review && !fill) return []
    const n = review || manages(c) ? get("SELECT COUNT(*) n, SUM(status='pending') p FROM submissions WHERE form_id=?", f.id)! : { n: 0, p: 0 }
    return [{ id: f.id, slug: f.slug, name: f.name, open: f.open, who: f.settings.who, canManage: manages(c), canReview: review, canFill: fill, total: n.n, pending: n.p ?? 0 }]
  })))
  /** The last answers of the forms this person reviews, and how each form is going. */
  ws.get('/widget/answers', (c) => {
    const mine = all('SELECT * FROM forms WHERE wid=? ORDER BY at DESC', c.get('w').id).map(readForm).filter((f) => reviews(c, f))
    return c.json(mine.map((f) => { const n = get("SELECT COUNT(*) n, SUM(status='pending') p, SUM(status='accepted') a, SUM(status='denied') d, MAX(at) last FROM submissions WHERE form_id=?", f.id)!; return { id: f.id, name: f.name, open: f.open, total: n.n, pending: n.p ?? 0, accepted: n.a ?? 0, denied: n.d ?? 0, last: n.last } }))
  })
  ws.post('/forms', async (c) => {
    need(c, 'forms.manage')
    const v = await c.req.json(), start = FORM_STARTERS.find((x) => x.id === v.starter) ?? FORM_STARTERS.at(-1)!, name = str(v.name, 'Name', 80), id = newId(), wid = c.get('w').id
    const all = settings(c, { ...start.settings }, DEFAULT_FORM)
    run('INSERT INTO forms(id,wid,slug,name,open,fields,settings,blocks,at) VALUES(?,?,?,?,0,?,?,?,?)', id, wid, slug(wid, name), name, JSON.stringify(questions(v.fields ?? start.fields)), JSON.stringify(all), JSON.stringify(blocks(v.blocks ?? [])), Date.now())
    audit(c, 'Created a form', name)
    return c.json({ id })
  })
  ws.get('/forms/:fid', (c) => { need(c, 'forms.manage'); return c.json(form(c)) })
  ws.put('/forms/:fid', async (c) => {
    need(c, 'forms.manage')
    const f = form(c), v = await c.req.json(), wid = c.get('w').id
    const next = { name: v.name !== undefined ? str(v.name, 'Name', 80) : f.name, open: v.open !== undefined ? !!v.open : f.open, fields: v.fields ? questions(v.fields) : f.fields, settings: v.settings ? settings(c, v.settings, f.settings) : f.settings,
      blocks: v.blocks ? blocks(v.blocks).filter((b) => PUBLIC_BLOCKS.includes(b.type)) : f.blocks, look: v.look ? pageLook(v.look) : f.look }
    const path = v.slug !== undefined && v.slug !== f.slug ? slug(wid, str(v.slug, 'Address', 40), f.id) : f.slug
    run('UPDATE forms SET name=?,slug=?,open=?,fields=?,settings=?,blocks=?,look=? WHERE id=?', next.name, path, +next.open, JSON.stringify(next.fields), JSON.stringify(next.settings), JSON.stringify(next.blocks), JSON.stringify(next.look), f.id)
    audit(c, next.open === f.open ? 'Edited a form' : next.open ? 'Opened a form' : 'Closed a form', next.name)
    return c.json({ slug: path })
  })
  ws.delete('/forms/:fid', (c) => { need(c, 'forms.manage'); const f = form(c); run('DELETE FROM forms WHERE id=?', f.id); audit(c, 'Deleted a form', f.name); return c.json({ ok: true }) })

  const ROW = `SELECT s.*, u.username, u.display_name, u.avatar, m.roles held, (SELECT COUNT(*) FROM submission_votes WHERE submission_id=s.id AND value=1) up, (SELECT COUNT(*) FROM submission_votes WHERE submission_id=s.id AND value=-1) down,
    (SELECT value FROM submission_votes WHERE submission_id=s.id AND user_id=?) mine FROM submissions s LEFT JOIN users u ON u.id=s.user_id LEFT JOIN members m ON m.user_id=s.user_id AND m.wid=? `
  const brief = (r: any, names: Map<string, string>) => ({ id: r.id, formId: r.form_id, person: person(r), at: r.at, status: r.status, score: r.score, total: r.total, up: r.up, down: r.down, myVote: r.mine ?? 0, role: r.held ? names.get(JSON.parse(r.held)[0]) ?? '' : '' })
  const names = (c: Ctx) => new Map(readRoles(c.get('w').id).map((r) => [r.id, r.name]))
  const inbox = (c: Ctx) => { const f = form(c); if (!reviews(c, f)) need(c, 'forms.review'); return f }

  ws.get('/forms/:fid/submissions', (c) => {
    const f = inbox(c), status = c.req.query('status') ?? 'pending', n = names(c)
    const rows = status === 'all' ? all(ROW + 'WHERE form_id=? ORDER BY s.at DESC LIMIT 1000', c.get('me').id, c.get('w').id, f.id) : all(ROW + 'WHERE form_id=? AND s.status=? ORDER BY s.at DESC LIMIT 300', c.get('me').id, c.get('w').id, f.id, oneOf(status, ['pending', 'accepted', 'denied'], 'Status'))
    return c.json(rows.map((r) => ({ ...brief(r, n), ...(status === 'all' ? { answers: JSON.parse(r.answers), fields: JSON.parse(r.fields) } : {}) })))
  })
  const one = (c: Ctx) => {
    const f = inbox(c), r = get(ROW + 'WHERE s.id=? AND form_id=?', c.get('me').id, c.get('w').id, c.req.param('sid')!, f.id) ?? fail('That answer no longer exists.', 404)
    return { f, r }
  }
  ws.get('/forms/:fid/submissions/:sid', (c) => {
    const { f, r } = one(c), role = readRoles(c.get('w').id).find((x) => x.id === f.settings.acceptRole), reviewer = r.reviewer_id && get('SELECT display_name FROM users WHERE id=?', r.reviewer_id)
    return c.json({ ...brief(r, names(c)), reply: r.reply, reviewer: reviewer?.display_name ?? '', decidedAt: r.decided_at, fields: JSON.parse(r.fields), answers: JSON.parse(r.answers), pass: f.settings.pass, acceptRole: role?.name ?? '', own: r.user_id === c.get('me').id && !c.get('me').isOwner,
      others: r.user_id ? all('SELECT id, status, at FROM submissions WHERE form_id=? AND user_id=? AND id<>? ORDER BY at DESC LIMIT 10', f.id, r.user_id, r.id) : [],
      notes: all('SELECT n.*, u.username, u.display_name, u.avatar FROM submission_notes n JOIN users u ON u.id=n.user_id WHERE submission_id=? ORDER BY at', r.id).map((n) => ({ id: n.id, person: person(n), body: n.body, at: n.at })) })
  })
  const notOwn = (c: Ctx, r: any) => { if (r.user_id === c.get('me').id && !c.get('me').isOwner) fail('Someone else has to review your own answers.', 403) }
  ws.post('/forms/:fid/submissions/:sid/vote', async (c) => {
    const { r } = one(c), value = Number((await c.req.json()).value); notOwn(c, r)
    run('DELETE FROM submission_votes WHERE submission_id=? AND user_id=?', r.id, c.get('me').id)
    if (value === 1 || value === -1) run('INSERT INTO submission_votes VALUES(?,?,?)', r.id, c.get('me').id, value)
    return c.json({ ok: true })
  })
  ws.post('/forms/:fid/submissions/:sid/notes', async (c) => { const { r } = one(c); notOwn(c, r); run('INSERT INTO submission_notes VALUES(?,?,?,?,?)', newId(), r.id, c.get('me').id, str((await c.req.json()).body, 'Note', 2000), Date.now()); return c.json({ ok: true }) })
  ws.delete('/forms/:fid/submissions/:sid', (c) => { const { f, r } = one(c); need(c, 'forms.manage'); run('DELETE FROM submissions WHERE id=?', r.id); audit(c, 'Deleted an answer', f.name); return c.json({ ok: true }) })
  ws.post('/forms/:fid/submissions/:sid/decide', async (c) => {
    const { f, r } = one(c), v = await c.req.json(), w = c.get('w'), status = oneOf(v.status, ['accepted', 'denied', 'pending'], 'Status'), reply = str(v.reply ?? '', 'Message', 1000, 0)
    notOwn(c, r)
    let ranked = ''
    if (status === 'accepted' && v.rank && f.settings.acceptRole && r.user_id) {
      const roles = readRoles(w.id), to = roles.find((x) => x.id === f.settings.acceptRole) ?? fail('That rank does not exist.', 404)
      const held: string[] = DEMO ? JSON.parse(r.held ?? '[]') : await roblox.userRoles(r.user_id, w.groupId)
      const now = roles.find((x) => held.includes(x.id)) ?? fail('They are not in the Roblox group. Ask them to join, or accept without changing their rank.')
      if (now.rank < to.rank) {
        if (!DEMO) { const key = secrets(w.id).robloxKey ?? process.env.ROBLOX_API_KEY ?? fail('Add a Roblox API key in Settings, Integrations to change ranks from here.'); await roblox.changeRole(w.groupId, r.user_id, now.id, to.id, key) }
        run('INSERT INTO members VALUES(?,?,?) ON CONFLICT DO UPDATE SET roles=excluded.roles', w.id, r.user_id, JSON.stringify([...held.filter((x) => x !== now.id && x !== to.id), to.id]))
        run('INSERT INTO staff_log(id,wid,user_id,author_id,kind,body,at) VALUES(?,?,?,?,?,?,?)', newId(), w.id, r.user_id, c.get('me').id, 'rank', `${now.name} → ${to.name} (${f.name})`, Date.now())
        trackRanks(w.id, [{ id: r.user_id, roleId: to.id, role: to.name }])
        ranked = to.name
      }
    }
    run('UPDATE submissions SET status=?, reply=?, reviewer_id=?, decided_at=? WHERE id=?', status, reply, c.get('me').id, status === 'pending' ? null : Date.now(), r.id)
    if (r.user_id && status !== 'pending') tell(w.id, [r.user_id], status === 'accepted' ? 'form-yes' : 'form-no', { form: f.name }, `apply:${f.slug}`, c.get('me').id)
    audit(c, status === 'accepted' ? 'Accepted an answer' : status === 'denied' ? 'Denied an answer' : 'Reopened an answer', `${f.name}: ${r.username ?? '–'}${ranked ? ` → ${ranked}` : ''}`)
    return c.json({ ranked })
  })
}
