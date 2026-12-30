// Departments seen from inside: who is in each one, and what the people who run them can do.
import type { Hono } from 'hono'
import type { Team } from '../shared/types.ts'
import { isCurrent, readTeams, resolve, readBook } from './access.ts'
import { get, run } from './db.ts'
import { date, fail, int } from './input.ts'
import { tell } from './live.ts'
import type { Member } from './outside.ts'
import { bossOf } from './people.ts'
import { audit, can, staff, syncSoon, type Ctx, type Env } from './workspace.ts'

const heads = (t: Pick<Team, 'people'>, id: number) => t.people.some((p) => p.id === id && p.head && isCurrent(p.until))
const runs = new WeakMap<Ctx, string[]>()
/** The departments this person runs. It is asked for many times in each request, so it is worked out once. */
export function headOf(c: Ctx): string[] {
  let list = runs.get(c)
  if (!list) runs.set(c, list = readTeams(c.get('w').id).filter((t) => c.get('me').tokens.includes('g:' + t.id) && heads(t, c.get('me').id)).map((t) => t.id))
  return list
}
/** Whether someone answers to this person: as their line manager, or in a department they run. Never someone of a higher rank. */
export function leads(c: Ctx, p: Pick<Member, 'id' | 'rank' | 'tokens'>) {
  const me = c.get('me')
  if (p.id === me.id) return false
  if (bossOf(c.get('w').id, p.id) === me.id) return true
  return p.rank <= me.rank && headOf(c).some((id) => p.tokens.includes('g:' + id))
}
/** Whoever runs things for a person, to tell them about it. */
export function leadersOf(wid: string, p: Pick<Member, 'id' | 'tokens'>) {
  const boss = bossOf(wid, p.id)
  return [...new Set([...(boss ? [boss] : []), ...readTeams(wid).filter((t) => p.tokens.includes('g:' + t.id)).flatMap((t) => t.people.filter((x) => heads(t, x.id)).map((x) => x.id))])].filter((id) => id !== p.id)
}

export function departmentRoutes(ws: Hono<Env>, tools: { cantGive: (c: Ctx, t: Team) => boolean; mayAssign: (c: Ctx, p: { id: number; rank: number }) => boolean }) {
  const brief = (p: Member) => ({ id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar, role: p.role })
  ws.get('/departments', (c) => {
    const w = c.get('w'), me = c.get('me'), team = staff(w.id), mine = new Set(me.tokens.filter((x) => x.startsWith('g:')).map((x) => x.slice(2))), run = headOf(c)
    return c.json(readTeams(w.id).filter((t) => mine.has(t.id) || can(c, 'staff.view')).map((t) => ({
      id: t.id, name: t.name, color: t.color, mine: mine.has(t.id), canManage: run.includes(t.id) && !tools.cantGive(c, t),
      people: team.filter((p) => p.tokens.includes('g:' + t.id)).map((p) => { const x = t.people.find((y) => y.id === p.id); return { ...brief(p), head: heads(t, p.id), until: x?.until ?? '', byRank: !x, canRemove: !!x && !x.head && p.id !== me.id && (me.isOwner || p.rank < me.rank) } }).sort((a, b) => +b.head - +a.head),
    })))
  })
  /** Whoever runs a department decides who is in it, among the people below them. They can't name other heads. */
  const own = (c: Ctx) => {
    const t = readTeams(c.get('w').id).find((x) => x.id === c.req.param('id')) ?? fail('That department does not exist.', 404)
    if (!headOf(c).includes(t.id)) fail('Only whoever runs the department can do this.', 403)
    if (tools.cantGive(c, t)) fail("It has permissions you can't give.", 403)
    return t
  }
  const save = (c: Ctx, t: Team, people: Team['people']) => { run('UPDATE teams SET people=? WHERE id=?', JSON.stringify(people), t.id); syncSoon(c.get('w').id) }
  ws.post('/departments/:id/people', async (c) => {
    const t = own(c), w = c.get('w'), me = c.get('me'), v = await c.req.json(), id = int(v.id, 'Person', 1, Number.MAX_SAFE_INTEGER), until = v.until ? date(v.until, 'Date') : ''
    const m = get('SELECT m.roles, u.username FROM members m JOIN users u ON u.id=m.user_id WHERE m.wid=? AND m.user_id=?', w.id, id) ?? fail('That person is not in the group.', 404)
    if (t.people.some((p) => p.id === id)) fail('They are already in the department.', 409)
    if (id === me.id || (!me.isOwner && resolve(readBook(w.id), id, JSON.parse(m.roles)).rank >= me.rank)) fail('You can only add people below you.', 403)
    save(c, t, [...t.people, { id, ...(until && { until }) }])
    tell(w.id, [id], 'department-in', { name: t.name }, '', me.id); audit(c, 'Changed departments', `${m.username}: +${t.name}`)
    return c.json({ ok: true })
  })
  ws.delete('/departments/:id/people/:uid', (c) => {
    const t = own(c), w = c.get('w'), me = c.get('me'), id = Number(c.req.param('uid')), p = t.people.find((x) => x.id === id) ?? fail('That person is not in the department.', 404), x = staff(w.id).find((y) => y.id === id)
    if (p.head || id === me.id || (x && !me.isOwner && x.rank >= me.rank)) fail('You can only take out people below you.', 403)
    save(c, t, t.people.filter((y) => y.id !== id))
    tell(w.id, [id], 'department-out', { name: t.name }, '', me.id); audit(c, 'Changed departments', `${x?.username ?? id}: -${t.name}`)
    return c.json({ ok: true })
  })
}
