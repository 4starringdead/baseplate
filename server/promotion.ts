// Requirements to go up: who meets them, who is close, and since when each person has their rank.
import type { Hono } from 'hono'
import { ATTENDED } from './sessions.ts'
import { type Check, type Next, type Promotion, asksNothing } from '../shared/promotion.ts'
import type { Quota, Workspace } from '../shared/types.ts'
import { readRoles } from './access.ts'
import { all, get, run, tx } from './db.ts'
import { date, fail, ids, int, str } from './input.ts'
import { outsider, type Member } from './outside.ts'
import { courseNames, passedCourses } from './courses.ts'
import { leads } from './departments.ts'
import { localDay, localMidnight, period } from './time.ts'
import { audit, can, need, staff, type Ctx, type Env } from './workspace.ts'

const DAY = 86400_000
type Progress = (w: Workspace, people: Member[], c?: Ctx, shift?: number) => (Quota & { people: { person: { id: number }; value: number }[] })[]
let progress: Progress = () => []

/** Notes when someone's rank changes. The first time we can only guess: their last change here, or the first time we saw them play. */
export function trackRanks(wid: string, people: Pick<Member, 'id' | 'roleId' | 'role'>[]) {
  const known = new Map(all('SELECT user_id, role_id FROM rank_since WHERE wid=?', wid).map((r) => [r.user_id as number, r.role_id as string]))
  for (const p of people) {
    if (!p.roleId || known.get(p.id) === p.roleId) continue
    let at = Date.now(), sure = 1
    if (!known.has(p.id)) {
      const log = get("SELECT at, body FROM staff_log WHERE wid=? AND user_id=? AND kind='rank' ORDER BY at DESC LIMIT 1", wid, p.id)
      if (log && (log.body.endsWith('→ ' + p.role) || log.body.includes(`→ ${p.role} (`))) at = log.at
      else { at = get('SELECT MIN(start) at FROM activity WHERE wid=? AND user_id=?', wid, p.id)?.at ?? at; sure = 0 }
    }
    run('INSERT INTO rank_since(wid,user_id,role_id,at,sure) VALUES(?,?,?,?,?) ON CONFLICT DO UPDATE SET role_id=excluded.role_id, at=excluded.at, sure=excluded.sure', wid, p.id, p.roleId, at, sure)
  }
}

/** What each person needs for their next ranks and how far they are. With `only`, for that rank even if it is not the next one. */
export function nextRanks(w: Workspace, people: Member[], only = ''): Map<number, Next[]> {
  const rules = w.promotion, roles = readRoles(w.id), now = Date.now(), out = new Map<number, Next[]>()
  const goals = (p: Member) => roles.filter((r) => rules[r.id] && !asksNothing(rules[r.id]) && (only ? r.id === only && r.rank > p.rank : rules[r.id].from.includes(p.roleId))).reverse()
  const some = people.filter((p) => p.roleId && goals(p).length)
  if (!some.length) return out
  trackRanks(w.id, some)
  const since = new Map(all('SELECT * FROM rank_since WHERE wid=?', w.id).map((r) => [r.user_id as number, r]))
  const one = some.length === 1 ? +some[0].id : 0 // Reading everything for one person would be a waste.
  const count = (who: string, sql: string, ...more: (string | number)[]) => new Map(all(`${sql}${one ? ` AND ${who}=${one}` : ''} GROUP BY ${who}`, w.id, ...more).map((r) => [r.u as number, r.n as number]))
  const minutes = count('a.user_id', 'SELECT a.user_id u, SUM(a.end-MAX(a.start,s.at)) n FROM activity a JOIN rank_since s ON s.wid=a.wid AND s.user_id=a.user_id WHERE a.wid=? AND a.end>s.at')
  const hosted = count('x.host_id', 'SELECT x.host_id u, COUNT(*) n FROM sessions x JOIN rank_since s ON s.wid=x.wid AND s.user_id=x.host_id WHERE x.wid=? AND x.start>=s.at AND x.start<=?', now)
  const attended = count('k.user_id', `SELECT k.user_id u, COUNT(*) n FROM claims k JOIN sessions x ON x.id=k.session_id JOIN rank_since s ON s.wid=x.wid AND s.user_id=k.user_id WHERE x.wid=? AND x.start>=s.at AND x.start<=? AND ${ATTENDED}`, now)
  const sanctions = count('user_id', 'SELECT user_id u, COUNT(*) n FROM sanctions WHERE wid=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)', now)
  const forms = new Map(all('SELECT id, name FROM forms WHERE wid=?', w.id).map((f) => [f.id as string, f.name as string]))
  const passed = new Set(all("SELECT s.form_id f, s.user_id u FROM submissions s JOIN forms f ON f.id=s.form_id WHERE f.wid=? AND s.status='accepted' AND s.user_id IS NOT NULL", w.id).map((r) => `${r.f}:${r.u}`))
  const courses = courseNames(w.id), trained = passedCourses(w.id)
  // Finished periods, newest first. Being away for part of one excuses it.
  const most = Math.max(0, ...some.flatMap((p) => goals(p).map((r) => rules[r.id].quotas))), past: { missed: Set<number>; had: Set<number> }[] = []
  for (let i = 1; i <= most; i++) {
    const missed = new Set<number>(), had = new Set<number>()
    for (const q of progress(w, some, undefined, -i)) {
      const [from, to] = period(w.timezone, q.period, now, -i), a = localDay(w.timezone, from).iso, b = localDay(w.timezone, to - 1).iso
      const away = new Set(all("SELECT user_id FROM notices WHERE wid=? AND status='approved' AND start<=? AND end>=?", w.id, b, a).map((r) => r.user_id))
      for (const x of q.people) { had.add(x.person.id); if (x.value < q.target && !away.has(x.person.id)) missed.add(x.person.id) }
    }
    past.push({ missed, had })
  }
  for (const p of some) {
    const s = since.get(p.id)!
    out.set(p.id, goals(p).map((r) => {
      const q = rules[r.id], checks: Check[] = [], add = (key: Check['key'], value: number, target: number) => { if (target) checks.push({ key, value: Math.min(value, 1e6), target, met: value >= target }) }
      add('minutes', Math.floor((minutes.get(p.id) ?? 0) / 60000), q.minutes)
      add('days', Math.floor((now - s.at) / DAY), q.days)
      add('hosted', hosted.get(p.id) ?? 0, q.hosted)
      add('attended', attended.get(p.id) ?? 0, q.attended)
      if (q.quotas && past.slice(0, q.quotas).some((x) => x.had.has(p.id))) { let n = 0; while (n < q.quotas && !past[n].missed.has(p.id)) n++; checks.push({ key: 'quotas', value: n, target: q.quotas, met: n >= q.quotas }) }
      if (q.clean) { const n = sanctions.get(p.id) ?? 0; checks.push({ key: 'clean', value: n, target: 0, met: !n }) }
      if (q.form && forms.has(q.form)) { const ok = passed.has(`${q.form}:${p.id}`); checks.push({ key: 'form', value: +ok, target: 1, met: ok, name: forms.get(q.form) }) }
      const asked = (q.courses ?? []).filter((x) => courses.has(x))
      if (asked.length) { const left = asked.filter((x) => !trained.has(`${x}:${p.id}`)); checks.push({ key: 'courses', value: asked.length - left.length, target: asked.length, met: !left.length, name: left.map((x) => courses.get(x)).join(', ') }) }
      return { roleId: r.id, role: r.name, since: s.at, known: !!s.sure, checks, ready: checks.every((x) => x.met), strict: q.strict }
    }))
  }
  return out
}
/** The requirements of one rank for one person, or null if it asks for nothing. */
export const towards = (w: Workspace, p: Member, roleId: string) => nextRanks(w, [p], roleId).get(p.id)?.[0] ?? null

export function promotionRoutes(ws: Hono<Env>, tools: { progress: Progress; canPropose: (c: Ctx, p: Member) => boolean; canRank: (c: Ctx, id: number, rank: number) => boolean }) {
  progress = tools.progress
  const deals = (c: Ctx, p: Member) => tools.canPropose(c, p) || tools.canRank(c, p.id, p.rank) || c.get('me').isOwner || leads(c, p)
  ws.get('/staff/:id/next', async (c) => {
    const w = c.get('w'), id = Number(c.req.param('id')), mate = staff(w.id).find((x) => x.id === id), p = mate ?? outsider(w.id, id) ?? fail('That person is not in the team.', 404), self = p.id === c.get('me').id
    if (!self && !deals(c, p)) fail("Your rank doesn't have permission for this.", 403)
    const to = str(c.req.query('to') ?? '', 'Rank', 40, 0), list = nextRanks(w, [p], to).get(p.id) ?? []
    // Someone who isn't told about their sanctions doesn't find out here either.
    const shown = self && !w.discipline.show && !c.get('me').isOwner ? list.map((n) => { const checks = n.checks.filter((x) => x.key !== 'clean'); return { ...n, checks, ready: checks.every((x) => x.met) } }) : list
    return c.json({ list: shown, canSet: !self && tools.canRank(c, p.id, p.rank) })
  })
  /** Everyone this person could propose, with the ones who meet everything first. */
  ws.get('/ready', (c) => {
    const w = c.get('w'), me = c.get('me'), mine = staff(w.id).filter((p) => p.id !== me.id && (tools.canPropose(c, p) || tools.canRank(c, p.id, p.rank))), next = nextRanks(w, mine)
    const below = new Set(readRoles(w.id).filter((r) => me.isOwner || r.rank < me.rank).map((r) => r.id))
    const asked = new Map(all("SELECT user_id, to_id FROM proposals WHERE wid=? AND status='pending'", w.id).map((r) => [r.user_id as number, r.to_id as string])), share = (n: Next) => (n.ready ? 2 : n.checks.filter((x) => x.met).length / n.checks.length)
    return c.json(mine.flatMap((p) => { const list = next.get(p.id)?.filter((n) => below.has(n.roleId)); return list?.length ? [{ person: { id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar, inTeam: true, inGroup: true, role: p.role, roleId: p.roleId, rank: p.rank, canPropose: tools.canPropose(c, p) }, next: list, asked: asked.get(p.id) ?? '' }] : [] })
      .sort((a, b) => Math.max(...b.next.map(share)) - Math.max(...a.next.map(share))))
  })
  /** We may have guessed when someone got their rank. Whoever can change it can correct it. */
  ws.put('/staff/:id/rank-since', async (c) => {
    const w = c.get('w'), p = staff(w.id).find((x) => x.id === Number(c.req.param('id'))) ?? fail('That person is not in the team.', 404)
    if (!tools.canRank(c, p.id, p.rank)) fail('You can only change the rank of people below you.', 403)
    const day = date((await c.req.json()).date, 'Date'), [y, m, d] = day.split('-').map(Number), at = localMidnight(w.timezone, y, m - 1, d)
    if (at > Date.now()) fail('That day has not come yet.')
    run('INSERT INTO rank_since(wid,user_id,role_id,at,sure) VALUES(?,?,?,?,1) ON CONFLICT DO UPDATE SET role_id=excluded.role_id, at=excluded.at, sure=1', w.id, p.id, p.roleId, at)
    audit(c, 'Changed since when someone has their rank', `${p.username}: ${p.role}, ${day}`)
    return c.json({ ok: true })
  })
  ws.put('/promotion', async (c) => {
    need(c, 'permissions')
    const w = c.get('w'), v = (await c.req.json()).promotion ?? {}, roles = new Map(readRoles(w.id).map((r) => [r.id, r])), out: Promotion = {}
    for (const [id, x] of Object.entries<any>(v)) {
      const to = roles.get(id)
      if (!to) continue // The rank was deleted in Roblox.
      const from = ids(x.from).filter((r) => roles.has(r) && roles.get(r)!.rank < to.rank), form = str(x.form ?? '', 'Form', 40, 0)
      if (form && !get('SELECT 1 FROM forms WHERE id=? AND wid=?', form, w.id)) fail('That form no longer exists.', 404)
      const r = { from, minutes: int(x.minutes, 'Hours', 0, 600_000), days: int(x.days, 'Days', 0, 3650), hosted: int(x.hosted, 'Sessions', 0, 1000), attended: int(x.attended, 'Sessions', 0, 1000), quotas: int(x.quotas, 'Quotas', 0, 12), clean: !!x.clean, form, courses: ids(x.courses).filter((y) => courseNames(w.id).has(y)), strict: !!x.strict }
      if (!from.length) fail(`Choose which rank people come from to reach ${to.name}.`)
      if (!asksNothing(r)) out[id] = r
    }
    run('UPDATE workspaces SET promotion=? WHERE id=?', JSON.stringify(out), w.id)
    tx(() => trackRanks(w.id, staff(w.id)))
    audit(c, 'Edited the requirements to go up')
    return c.json({ ok: true })
  })
}
