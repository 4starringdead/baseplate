// "When this happens, do that." Rules a company writes once and that work on their own.
import type { Hono } from 'hono'
import type { Action, Automation, AutomationRun, Trigger } from '../shared/automations.ts'
import type { Person } from '../shared/types.ts'
import { fits, readRoles } from './access.ts'
import { actAs } from './auth.ts'
import { all, get, newId, run, tx } from './db.ts'
import { leadersOf } from './departments.ts'
import { fail, ids, int, list, oneOf, str } from './input.ts'
import { changed, tell } from './live.ts'
import { nextRanks } from './promotion.ts'
import { awayIn, type Progress } from './report.ts'
import { localDay, localMidnight, period } from './time.ts'
import { audit, membership, need, readWorkspace, staff, type Ctx, type Env } from './workspace.ts'

const DAY = 86400_000, HOUR = 3600_000
type Member = ReturnType<typeof staff>[number]
type W = ReturnType<typeof readWorkspace>
type Rule = { id: string; wid: string; name: string; on: boolean; trigger: Trigger; roles: string[]; actions: Action[]; user_id: number; at: number; paused: string }
type Hit = { p: Member; /** The same key never runs twice for the same person. */ key: string; n: number }
const read = (r: any): Rule => ({ ...r, on: !!r.enabled, trigger: JSON.parse(r.trigger), roles: JSON.parse(r.roles), actions: JSON.parse(r.actions) })
let progress: Progress = () => [], send: (path: string, init: RequestInit) => Promise<Response> = async () => new Response()

/** Notes who is in the team, to know who is new. The first time everyone was already here. */
export function seeStaff(wid: string, team = staff(wid)) {
  const seen = new Set(all('SELECT user_id FROM staff_seen WHERE wid=?', wid).map((r) => r.user_id)), first = !seen.size
  for (const p of team) if (!seen.has(p.id)) run('INSERT INTO staff_seen(wid,user_id,at) VALUES(?,?,?)', wid, p.id, first ? 0 : Date.now())
}

/** Everyone this has happened to, whether it has already run for them or not. */
function matches(w: W, trigger: Trigger, roles: string[]): Hit[] {
  const everyone = staff(w.id), team = everyone.filter((p) => fits(p.tokens, roles)), by = new Map(team.map((p) => [p.id, p])), now = Date.now(), n = trigger.n
  const seen = () => new Map(all('SELECT user_id, at FROM staff_seen WHERE wid=?', w.id).map((r) => [r.user_id as number, r.at as number]))
  const hit = (id: number, key: string, count = n): Hit[] => { const p = by.get(id); return p ? [{ p, key, n: count }] : [] }
  switch (trigger.kind) {
    case 'joined': return [...seen()].filter(([, at]) => at > 0).flatMap(([id, at]) => hit(id, `joined:${at}`))
    case 'course': return all('SELECT p.user_id u, p.course_id c, p.passed_at at FROM course_people p JOIN courses c ON c.id=p.course_id WHERE c.wid=? AND p.passed_at IS NOT NULL', w.id).filter((r) => !trigger.id || r.c === trigger.id).flatMap((r) => hit(r.u, `${r.c}:${r.at}`))
    case 'form': return all("SELECT s.id, s.user_id u, s.form_id f FROM submissions s JOIN forms f ON f.id=s.form_id WHERE f.wid=? AND s.status='accepted' AND s.user_id IS NOT NULL", w.id).filter((r) => !trigger.id || r.f === trigger.id).flatMap((r) => hit(r.u, r.id))
    case 'rank': return all('SELECT user_id u, role_id r, at FROM rank_since WHERE wid=? AND sure=1', w.id).filter((r) => (!trigger.id || r.r === trigger.id) && by.get(r.u)?.roleId === r.r).flatMap((r) => hit(r.u, `${r.r}:${r.at}`))
    case 'ready': return [...nextRanks(w, team)].flatMap(([id, next]) => next.filter((x) => x.ready && (!trigger.id || x.roleId === trigger.id)).slice(0, 1).flatMap((x) => hit(id, `${x.roleId}:${x.since}`)))
    case 'absent': {
      // Counted in the thirty days before each one. With 2, it runs on the second, on the fourth, and so on.
      const list = all("SELECT s.id, s.start, k.user_id u FROM claims k JOIN sessions s ON s.id=k.session_id WHERE s.wid=? AND k.state='absent' ORDER BY s.start", w.id), turn = new Map<number, number>(), out: Hit[] = []
      for (const x of list) { const t = (turn.get(x.u) ?? 0) + 1, count = list.filter((y) => y.u === x.u && y.start <= x.start && y.start > x.start - 30 * DAY).length; if (count >= n && t >= n) { out.push(...hit(x.u, x.id, count)); turn.set(x.u, 0) } else turn.set(x.u, t) }
      return out
    }
    case 'points': {
      // The sanction that made them get there, with the points they had that day, so one that expires later never makes it run again.
      const list = all('SELECT id, user_id u, points, at, revoked_at r, expires_at e FROM sanctions WHERE wid=? ORDER BY at, rowid', w.id), on = (x: any, at: number) => (!x.r || x.r > at) && (!x.e || x.e > at), sum = (id: number, at: number, to = list.length) => list.slice(0, to).reduce((t, x) => t + (x.u === id && on(x, at) ? x.points : 0), 0), out: Hit[] = []
      list.forEach((x, i) => { if (!on(x, now)) return; const was = sum(x.u, x.at, i), is = sum(x.u, now); if (was < n && was + x.points >= n && is >= n) out.push(...hit(x.u, x.id, is)) })
      return out
    }
    case 'inactive': {
      const last = new Map(all('SELECT user_id u, MAX(end) at FROM activity WHERE wid=? GROUP BY user_id', w.id).map((r) => [r.u as number, r.at as number]))
      // If nobody at all has played, what stopped is the game script, not the team.
      if (!last.size || Math.max(...last.values()) < now - Math.min(n, 3) * DAY) return []
      const today = localDay(w.timezone).iso, away = awayIn(w.id, today, today), first = seen(), back = new Map(all("SELECT user_id u, MAX(end) d FROM notices WHERE wid=? AND status='approved' AND end<? GROUP BY user_id", w.id, today).map((r) => { const [y, m, d] = String(r.d).split('-').map(Number); return [r.u as number, localMidnight(w.timezone, y, m - 1, d + 1)] }))
      return team.filter((p) => !away.has(p.id) && !p.suspended).flatMap((p) => { const from = Math.max(last.get(p.id) ?? 0, back.get(p.id) ?? 0, first.get(p.id) ?? 0); return from && now - from >= n * DAY ? hit(p.id, `since:${from}`, Math.floor((now - from) / DAY)) : [] })
    }
    case 'quota': {
      const first = seen(), born = new Map(all('SELECT id, at FROM quotas WHERE wid=?', w.id).map((r) => [r.id as string, r.at as number])), out: Hit[] = [], oldest = (x: string) => get(`SELECT MIN(start) at FROM ${x} WHERE wid=?`, w.id)?.at ?? now, tracked = oldest('activity'), began = Math.min(tracked, oldest('sessions')) // Before anything was recorded, nobody could meet it.
      for (const kind of ['week', 'month'] as const) {
        const streak = new Map<number, number>(), over = new Set<number>(), start = new Map<number, number>(), [, end] = period(w.timezone, kind, now, -1)
        if (now < end + HOUR) continue // The game may still be sending the last minutes.
        for (let i = 1; i <= 520 && over.size < team.length; i++) {
          const [from, to] = period(w.timezone, kind, now, -i)
          if (to <= began) break
          const away = awayIn(w.id, localDay(w.timezone, from).iso, localDay(w.timezone, to - 1).iso), missed = new Set<number>()
          for (const q of progress(w, team, undefined, -i)) if (q.period === kind && (!trigger.id || q.id === trigger.id) && (born.get(q.id) ?? 0) <= from && (q.metric !== 'minutes' || tracked < to))
            for (const x of q.people) if (x.value < q.target && (q.metric !== 'manual' || x.mark) && !away.has(x.person.id) && (first.get(x.person.id) ?? 0) <= from) missed.add(x.person.id)
          for (const p of team) if (!over.has(p.id)) { if (missed.has(p.id)) { streak.set(p.id, (streak.get(p.id) ?? 0) + 1); start.set(p.id, from) } else over.add(p.id) }
        }
        // With 2, it runs on the second one in a row, again on the fourth, and so on.
        for (const [id, x] of streak) if (x >= n) out.push(...hit(id, `${kind}:${start.get(id)}:${Math.floor(x / n)}`, x))
      }
      return out
    }
  }
}
const isNew = (a: Rule, h: Hit) => !get('SELECT 1 FROM automation_runs WHERE automation_id=? AND user_id=? AND key=?', a.id, h.p.id, h.key)
const note = (a: Rule, h: Hit, state: string, detail = '') => run('INSERT INTO automation_runs(automation_id,user_id,key,at,state,detail) VALUES(?,?,?,?,?,?) ON CONFLICT DO UPDATE SET state=excluded.state, detail=excluded.detail', a.id, h.p.id, h.key, Date.now(), state, detail.slice(0, 500))
/** What has already happened when a rule is turned on stays in the past. */
const forget = (w: W, a: Rule) => tx(() => { for (const h of matches(w, a.trigger, a.roles)) if (isNew(a, h)) note(a, h, 'before') })

/** Does one thing as the person who wrote the rule, through the same doors they would use, so it can never do more than they can. */
async function act(w: W, a: Rule, x: Action, h: Hit) {
  const p = h.p, text = x.text.replace(/\{(name|user|rank|n)\}/g, (_, k: string) => ({ name: p.displayName, user: '@' + p.username, rank: p.role, n: String(h.n) })[k]!), who = `/w/${w.id}/staff/${p.id}`
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await send(path, { method, headers: { 'content-type': 'application/json', ...actAs(a.user_id) }, ...(body !== undefined && { body: JSON.stringify(body) }) }), said = await r.text() // Without the outer app, a refusal is plain text.
    if (!r.ok) throw new Error(r.status < 500 && said ? said : 'It could not be done.')
    return JSON.parse(said)
  }
  if (x.kind === 'message') tell(w.id, [p.id], 'auto', { text }, '')
  else if (x.kind === 'tell') { const team = staff(w.id), to = x.roles.length ? team.filter((y) => fits(y.tokens, x.roles)).map((y) => y.id) : leadersOf(w.id, p); tell(w.id, to.length ? to : [a.user_id], 'auto', { text }, `person:${p.id}`, p.id) }
  else if (x.kind === 'sanction') await call('POST', `${who}/sanctions`, { type: x.id, reason: text || a.name })
  else if (x.kind === 'propose') {
    const to = x.id || nextRanks(w, [p]).get(p.id)?.find((y) => y.ready)?.roleId || readRoles(w.id).filter((r) => r.rank > p.rank).sort((m, n) => m.rank - n.rank)[0]?.id
    if (!to) throw new Error('There is no rank above theirs.')
    await call('POST', `${who}/proposals`, { roleId: to, reason: text || a.name })
  } else if (x.kind === 'task') await call('POST', `/w/${w.id}/tasks`, { title: text || a.name, people: [p.id], due: x.days ? localDay(w.timezone, Date.now() + x.days * DAY).iso : '' })
  else if (x.kind === 'note') await call('POST', `${who}/log`, { kind: 'note', body: text || a.name })
  else if (x.kind === 'post') await call('POST', `/w/${w.id}/posts`, { body: text || a.name })
  else if (x.kind === 'department') {
    const now = await call('GET', `/w/${w.id}/access/${p.id}/departments`) as { id: string; on: boolean; until: string }[]
    if (!now.some((d) => d.id === x.id)) throw new Error('That department does not exist.')
    await call('PUT', `/w/${w.id}/access/${p.id}/departments`, { list: [...now.filter((d) => d.on && d.id !== x.id), { id: x.id, until: x.days ? localDay(w.timezone, Date.now() + x.days * DAY).iso : '' }].map(({ id, until }) => ({ id, until })) })
  }
}
let busy = false
/** Goes over every rule. Safe to call as often as needed. */
export async function runAutomations(only = '') {
  if (busy) return
  busy = true
  try {
    for (const row of all('SELECT * FROM workspaces WHERE id=? OR ?', only, +!only)) {
      const w = readWorkspace(row), team = staff(w.id)
      seeStaff(w.id, team)
      for (const a of all('SELECT * FROM automations WHERE wid=? AND enabled=1', w.id).map(read)) try {
        const hits = matches(w, a.trigger, a.roles).filter((h) => isNew(a, h)), most = Math.max(10, Math.ceil(team.length / 2))
        if (!hits.length) continue
        // Half the team at once is far more often a mistake than something that happened.
        if (hits.length > most) {
          run('UPDATE automations SET enabled=0, paused=? WHERE id=?', String(hits.length), a.id); tell(w.id, [a.user_id], 'auto-paused', { name: a.name, n: String(hits.length) }, 'automations:'); changed(w.id, 'automations')
          continue
        }
        for (const h of hits) {
          note(a, h, 'ok') // First, so a restart in the middle never does it twice.
          const wrong: string[] = []
          for (const x of a.actions) try { await act(w, a, x, h) } catch (e) { wrong.push((e as Error).message) }
          if (wrong.length) note(a, h, 'failed', wrong.join('\n'))
        }
        changed(w.id, 'automations')
      } catch (e) { console.error(`Automation ${a.name}:`, e) }
    }
  } finally { busy = false }
}
const waiting = new Map<string, ReturnType<typeof setTimeout>>()
/** Something changed in a company: look again in a moment, once. */
export function wake(wid: string) {
  if (process.env.NODE_ENV === 'test' || waiting.has(wid) || !get('SELECT 1 FROM automations WHERE wid=? AND enabled=1', wid)) return
  waiting.set(wid, setTimeout(() => { waiting.delete(wid); void runAutomations(wid) }, 3000).unref())
}

export function automationRoutes(ws: Hono<Env>, tools: { progress: Progress; send: typeof send }) {
  progress = tools.progress; send = tools.send
  const person = (id: number): Person | null => { const u = get('SELECT * FROM users WHERE id=?', id); return u ? { id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar } : null }
  const one = (c: Ctx) => { need(c, 'automations'); const r = get('SELECT * FROM automations WHERE id=? AND wid=?', c.req.param('id') ?? '', c.get('w').id); return r ? read(r) : fail('That automation no longer exists.', 404) }
  const trigger = (c: Ctx, v: any): Trigger => {
    const kind = oneOf(v?.kind, ['quota', 'inactive', 'absent', 'points', 'course', 'form', 'ready', 'rank', 'joined'] as const, 'Moment'), id = str(v.id ?? '', 'Option', 40, 0), wid = c.get('w').id
    const table = { quota: 'quotas', course: 'courses', form: 'forms', rank: 'roles', ready: 'roles' }[kind as string]
    if (id && table && !get(`SELECT 1 FROM ${table} WHERE id=? AND wid=?`, id, wid)) fail('What you chose no longer exists. Choose again.', 404)
    return { kind, id: table ? id : '', n: ({ quota: () => int(v.n, 'Times', 1, 12), inactive: () => int(v.n, 'Days', 1, 365), points: () => int(v.n, 'Points', 1, 1000), absent: () => int(v.n, 'Times', 1, 30) } as Record<string, () => number>)[kind]?.() ?? 0 }
  }
  const input = (c: Ctx, v: any) => {
    const w = c.get('w'), actions = list(v.actions, 'Actions', 5).map((x: any): Action => {
      const kind = oneOf(x?.kind, ['message', 'tell', 'sanction', 'propose', 'task', 'department', 'note', 'post'] as const, 'Action'), id = str(x.id ?? '', 'Option', 40, 0)
      if (kind === 'sanction' && !w.discipline.types.some((t) => t.id === id)) fail('Choose a type of sanction.')
      if (kind === 'propose' && id && !get('SELECT 1 FROM roles WHERE id=? AND wid=?', id, w.id)) fail('That rank does not exist.', 404)
      if (kind === 'department' && !get('SELECT 1 FROM teams WHERE id=? AND wid=?', id, w.id)) fail('Choose a department.')
      return { kind, id: ['sanction', 'propose', 'department'].includes(kind) ? id : '', text: str(x.text ?? '', 'Text', kind === 'task' ? 140 : 1000, ['message', 'tell', 'post', 'task', 'note'].includes(kind) ? 1 : 0), days: ['task', 'department'].includes(kind) ? int(x.days ?? 0, 'Days', 0, 365) : 0, roles: kind === 'tell' ? ids(x.roles) : [] }
    })
    if (!actions.length) fail('Choose at least one thing to do.')
    return { name: str(v.name, 'Name', 80), trigger: trigger(c, v.trigger), roles: ids(v.roles), actions }
  }
  ws.get('/automations', (c) => {
    need(c, 'automations')
    return c.json(all('SELECT * FROM automations WHERE wid=? ORDER BY at', c.get('w').id).map((r): Automation => { const a = read(r), s = get("SELECT COUNT(*) n, MAX(at) at FROM automation_runs WHERE automation_id=? AND state<>'before'", a.id)!; return { id: a.id, name: a.name, on: a.on, trigger: a.trigger, roles: a.roles, actions: a.actions, owner: person(a.user_id), at: a.at, paused: a.paused, runs: s.n, lastAt: s.at, failing: get("SELECT state FROM automation_runs WHERE automation_id=? AND state<>'before' ORDER BY at DESC, rowid DESC LIMIT 1", a.id)?.state === 'failed' } }))
  })
  /** The people it would apply to right now, before turning it on. */
  ws.post('/automations/preview', async (c) => { need(c, 'automations'); const v = await c.req.json(); seeStaff(c.get('w').id); return c.json({ people: matches(c.get('w'), trigger(c, v.trigger), ids(v.roles)).map((h) => person(h.p.id)) }) })
  ws.get('/automations/options', (c) => {
    need(c, 'automations')
    const wid = c.get('w').id, names = (t: string) => all(`SELECT id, name FROM ${t} WHERE wid=? ORDER BY name`, wid)
    return c.json({ quotas: names('quotas'), courses: names('courses'), forms: names('forms'), departments: names('teams') })
  })
  ws.get('/automations/:id/runs', (c) => { const a = one(c); return c.json(all("SELECT * FROM automation_runs WHERE automation_id=? AND state<>'before' ORDER BY at DESC, rowid DESC LIMIT 100", a.id).flatMap((r): AutomationRun[] => { const p = person(r.user_id); return p ? [{ person: p, at: r.at, state: r.state, detail: r.detail }] : [] })) })
  const start = (c: Ctx, id: string, now: boolean) => { const w = c.get('w'), a = read(get('SELECT * FROM automations WHERE id=?', id)); if (!a.on) return; seeStaff(w.id); if (!now) forget(w, a); wake(w.id) }
  ws.post('/automations', async (c) => {
    need(c, 'automations')
    const v = await c.req.json(), d = input(c, v), id = newId(), w = c.get('w')
    if (get('SELECT COUNT(*) n FROM automations WHERE wid=?', w.id)!.n >= 50) fail('There are too many automations.')
    run('INSERT INTO automations(id,wid,name,enabled,trigger,roles,actions,user_id,at) VALUES(?,?,?,1,?,?,?,?,?)', id, w.id, d.name, JSON.stringify(d.trigger), JSON.stringify(d.roles), JSON.stringify(d.actions), c.get('me').id, Date.now())
    start(c, id, !!v.now); audit(c, 'Created an automation', d.name)
    return c.json({ id })
  })
  /** Whoever edits it last answers for it: from then on it acts with their permissions. */
  ws.put('/automations/:id', async (c) => {
    const a = one(c), v = await c.req.json(), d = input(c, v)
    run('UPDATE automations SET name=?,trigger=?,roles=?,actions=?,user_id=?,paused=\'\',enabled=1 WHERE id=?', d.name, JSON.stringify(d.trigger), JSON.stringify(d.roles), JSON.stringify(d.actions), c.get('me').id, a.id)
    start(c, a.id, !!v.now); audit(c, 'Edited an automation', d.name)
    return c.json({ id: a.id })
  })
  ws.patch('/automations/:id', async (c) => {
    const a = one(c), on = !!(await c.req.json()).on
    run('UPDATE automations SET enabled=?, paused=\'\' WHERE id=?', +on, a.id)
    if (on) start(c, a.id, false)
    audit(c, on ? 'Turned on an automation' : 'Turned off an automation', a.name)
    return c.json({ ok: true })
  })
  ws.delete('/automations/:id', (c) => { const a = one(c); run('DELETE FROM automations WHERE id=?', a.id); audit(c, 'Deleted an automation', a.name); return c.json({ ok: true }) })
}
