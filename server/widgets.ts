// Small pieces of information for the canvases. Each one asks for the same permission as the full list it comes from.
import type { Hono } from 'hono'
import type { Block, Page, Person, Workspace } from '../shared/types.ts'
import { fits } from './access.ts'
import { all, get, run } from './db.ts'
import { fail, int, oneOf, str } from './input.ts'
import { localDay, localMidnight, period } from './time.ts'
import { allowed, can, chosen, need, staff, type Ctx, type Env } from './workspace.ts'

const DAY = 86400_000, HOUR = 3600_000
const brief = ({ id, username, displayName, avatar }: Person) => ({ id, username, displayName, avatar })

/** A block of a section that this person can open. */
function block(c: Ctx, id: string, type: Block['type']): Block | undefined {
  for (const p of all('SELECT blocks, roles, editors, hidden FROM pages WHERE wid=?', c.get('w').id)) {
    const edits = can(c, 'design') || chosen(c, JSON.parse(p.editors))
    if (!edits && (p.hidden || !allowed(c, JSON.parse(p.roles)))) continue
    const b = (JSON.parse(p.blocks) as Page['blocks']).find((x) => x.id === id && x.type === type && (edits || !x.hidden))
    if (b) return b
  }
}
const choices = (b: Block) => [...new Set(String(b.props.options ?? '').split('\n').map((x) => x.trim()).filter(Boolean))].slice(0, 12)

export type QuotaRow = { id: string; name: string; target: number; metric: string; endsAt: number; people: { person: Person; value: number; away: boolean }[] }
export function widgetRoutes(ws: Hono<Env>, tools: {
  minutes: (wid: string, from: number, to: number) => Map<number, number>
  quotas: (w: Workspace, people: ReturnType<typeof staff>) => QuotaRow[]
}) {
  const mineOrAll = (c: Ctx) => { const everyone = c.req.query('scope') === 'all'; if (everyone) need(c, 'activity.all'); return everyone ? null : c.get('me').id }
  const visits = (c: Ctx, from: number, who: number | null) => all<{ start: number; end: number }>(`SELECT start, end FROM activity WHERE wid=? AND end>? ${who === null ? '' : 'AND user_id=?'}`, c.get('w').id, from, ...(who === null ? [] : [who]))

  /** Minutes of each day, whole weeks from Monday. */
  ws.get('/widget/days', (c) => {
    const w = c.get('w'), n = int(c.req.query('weeks') ?? 18, 'Weeks', 4, 53), who = mineOrAll(c), today = localDay(w.timezone)
    const first = Date.UTC(today.y, today.m, today.d) - (today.weekday + (n - 1) * 7) * DAY, count = (n - 1) * 7 + today.weekday + 1
    const edge = Array.from({ length: count + 1 }, (_, i) => { const d = new Date(first + i * DAY); return localMidnight(w.timezone, d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) }), sum = new Array<number>(count).fill(0)
    for (const v of visits(c, edge[0], who)) for (let i = Math.max(0, Math.floor((v.start - edge[0]) / DAY) - 1); i < count && edge[i] < v.end; i++) sum[i] += Math.max(0, Math.min(v.end, edge[i + 1]) - Math.max(v.start, edge[i]))
    return c.json(sum.map((ms, i) => ({ date: new Date(first + i * DAY).toISOString().slice(0, 10), minutes: Math.floor(ms / 60000) })))
  })
  /** At what time of the day people play, over the last four weeks. */
  ws.get('/widget/hours', (c) => {
    const w = c.get('w'), who = mineOrAll(c), from = Date.now() - 28 * DAY, sum = new Array<number>(24).fill(0), shift = new Map<number, number>()
    const off = (at: number) => { const d = Math.floor(at / DAY); if (!shift.has(d)) { const l = localDay(w.timezone, d * DAY); shift.set(d, Math.round((d * DAY - localMidnight(w.timezone, l.y, l.m, l.d)) / 60000) * 60000) } return shift.get(d)! + (at - d * DAY) }
    for (const v of visits(c, from, who)) for (let at = Math.max(v.start, from); at < v.end;) { const local = off(at), next = Math.min(v.end, at + HOUR - (((local % HOUR) + HOUR) % HOUR)); sum[Math.floor(local / HOUR) % 24] += next - at; at = next }
    return c.json(sum.map((ms) => Math.floor(ms / 60000)))
  })
  /** The total of the team is nobody's private data, so it can be shown to everyone where someone placed this block. */
  ws.get('/widget/goal/:id', (c) => {
    const w = c.get('w'), b = block(c, c.req.param('id'), 'goal'), scope = b?.props.scope ?? c.req.query('scope'), team = scope !== 'mine'
    if (team && !b) need(c, 'activity.all')
    const [from, to] = period(w.timezone, (b?.props.period ?? c.req.query('period')) === 'month' ? 'month' : 'week'), map = tools.minutes(w.id, from, to)
    return c.json({ value: team ? [...map.values()].reduce((a, x) => a + x, 0) : map.get(c.get('me').id) ?? 0, endsAt: to })
  })
  ws.get('/widget/groups', (c) => {
    need(c, 'activity.all')
    const w = c.get('w'), by = oneOf(c.req.query('by') ?? 'rank', ['rank', 'team'], 'View'), [from, to] = period(w.timezone, 'week'), map = tools.minutes(w.id, from, to), out = new Map<string, { name: string; color: string; people: number; minutes: number }>()
    for (const p of staff(w.id)) for (const g of by === 'rank' ? [{ name: p.role, color: '' }] : p.teams) { if (!g.name) continue; const x = out.get(g.name) ?? { ...g, people: 0, minutes: 0 }; x.people++; x.minutes += map.get(p.id) ?? 0; out.set(g.name, x) }
    return c.json([...out.values()])
  })
  ws.get('/widget/quotas', (c) => {
    need(c, 'activity.all')
    const w = c.get('w')
    return c.json(tools.quotas(w, staff(w.id)).map((q) => { const due = q.people.filter((p) => !p.away); return { id: q.id, name: q.name, endsAt: q.endsAt, total: due.length, done: due.filter((p) => p.value >= q.target).length, missing: due.filter((p) => p.value < q.target).sort((a, b) => a.value - b.value).slice(0, 6).map((p) => p.person) } }))
  })
  ws.get('/widget/hosts', (c) => {
    need(c, 'sessions.view')
    const w = c.get('w'), hosted = c.req.query('by') !== 'attended', [from, to] = period(w.timezone, 'month'), now = Date.now(), team = new Map(staff(w.id).map((p) => [p.id, p]))
    const rows = all(hosted ? 'SELECT host_id u, COUNT(*) n FROM sessions WHERE wid=? AND start>=? AND start<? AND start<=? GROUP BY host_id'
      : 'SELECT k.user_id u, COUNT(*) n FROM claims k JOIN sessions s ON s.id=k.session_id WHERE wid=? AND start>=? AND start<? AND start<=? GROUP BY k.user_id', w.id, from, to, now)
    return c.json(rows.filter((r) => team.has(r.u)).map((r) => ({ person: brief(team.get(r.u)!), n: r.n as number })).sort((a, b) => b.n - a.n).slice(0, 50))
  })

  /** One detail of everyone, if the company lets this person read it. */
  const detail = (c: Ctx, kind: string) => {
    need(c, 'staff.view')
    const w = c.get('w'), f = w.profile.find((x) => x.kind === kind)
    if (!f || !allowed(c, f.view)) return null
    const info = new Map(all('SELECT user_id, info FROM person_info WHERE wid=?', w.id).map((r) => [r.user_id as number, JSON.parse(r.info).data?.[f.id]]))
    return staff(w.id).map((p) => ({ person: brief(p), role: p.role, value: info.get(p.id) as string | number | undefined }))
  }
  ws.get('/widget/birthdays', (c) => {
    const rows = detail(c, 'birthday'); if (!rows) return c.json(null)
    const { y, m, d } = localDay(c.get('w').timezone), today = Date.UTC(y, m, d)
    return c.json(rows.filter((r) => r.value).map((r) => { const [mm, dd] = String(r.value).split('-').map(Number); let at = Date.UTC(y, mm - 1, dd); if (at < today) at = Date.UTC(y + 1, mm - 1, dd); return { person: r.person, day: String(r.value), days: Math.round((at - today) / DAY) } }).sort((a, b) => a.days - b.days).slice(0, 30))
  })
  ws.get('/widget/newcomers', (c) => c.json(detail(c, 'joined')?.filter((r) => r.value).map((r) => ({ person: r.person, role: r.role, joined: r.value })).sort((a, b) => String(b.joined).localeCompare(String(a.joined))).slice(0, 30) ?? null))
  ws.get('/widget/times', (c) => c.json(detail(c, 'timezone')?.filter((r) => r.value).map((r) => ({ person: r.person, zone: r.value })) ?? null))
  ws.get('/widget/org', (c) => c.json(detail(c, 'manager')?.map((r) => ({ person: r.person, role: r.role, manager: r.value })) ?? null))
  ws.get('/widget/career', (c) => {
    need(c, 'staff.view')
    return c.json(all("SELECT l.id, l.body, l.at, u.id user_id, u.username, u.display_name, u.avatar FROM staff_log l JOIN users u ON u.id=l.user_id WHERE wid=? AND kind='rank' ORDER BY at DESC LIMIT 30", c.get('w').id)
      .map((r) => ({ id: r.id, text: r.body, at: r.at, person: { id: r.user_id, username: r.username, displayName: r.display_name, avatar: r.avatar } })))
  })
  ws.get('/widget/signatures', (c) => {
    need(c, 'docs.signatures')
    const w = c.get('w'), team = staff(w.id).filter((p) => p.can('docs.view'))
    return c.json(all("SELECT id, title, roles, version FROM docs WHERE wid=? AND kind='policy' ORDER BY title", w.id).map((d) => { const due = team.filter((p) => fits(p.tokens, JSON.parse(d.roles))), done = new Set(all('SELECT user_id FROM signatures WHERE doc_id=? AND version=?', d.id, d.version).map((s) => s.user_id)); return { id: d.id, title: d.title, total: due.length, done: due.filter((p) => done.has(p.id)).length } }))
  })

  // ---------- Polls ----------
  ws.get('/polls/:id', (c) => {
    const b = block(c, c.req.param('id'), 'poll')
    if (!b) return c.json({ live: false, votes: {}, mine: '' })
    const rows = all('SELECT choice, COUNT(*) n FROM poll_votes WHERE block_id=? AND wid=? GROUP BY choice', b.id, c.get('w').id), mine = get('SELECT choice FROM poll_votes WHERE block_id=? AND wid=? AND user_id=?', b.id, c.get('w').id, c.get('me').id)?.choice ?? '', open = choices(b)
    // Until they vote, people only see how many have done it.
    const show = !!mine || !!b.props.closed || can(c, 'design')
    return c.json({ live: true, total: rows.filter((r) => open.includes(r.choice)).reduce((a, r) => a + r.n, 0), votes: show ? Object.fromEntries(rows.map((r) => [r.choice, r.n])) : null, mine: open.includes(mine) ? mine : '' })
  })
  ws.post('/polls/:id', async (c) => {
    const b = block(c, c.req.param('id'), 'poll') ?? fail('That poll no longer exists.', 404), choice = str((await c.req.json()).choice, 'Option', 200, 0)
    if (b.props.closed) fail('This poll is closed.')
    if (!choice) run('DELETE FROM poll_votes WHERE block_id=? AND wid=? AND user_id=?', b.id, c.get('w').id, c.get('me').id)
    else if (!choices(b).includes(choice)) fail('That option does not exist.')
    else run('INSERT INTO poll_votes VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET choice=excluded.choice', c.get('w').id, b.id, c.get('me').id, choice)
    return c.json({ ok: true })
  })
}
