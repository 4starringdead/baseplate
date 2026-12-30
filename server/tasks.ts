// Things to do, for people or for a whole department.
import type { Hono } from 'hono'
import type { Task, TaskStatus } from '../shared/tasks.ts'
import { readTeams } from './access.ts'
import { all, get, newId, run } from './db.ts'
import { headOf, leads } from './departments.ts'
import { date, fail, list, oneOf, str } from './input.ts'
import { changed, tell } from './live.ts'
import { localDay } from './time.ts'
import { audit, can, staff, type Ctx, type Env } from './workspace.ts'

const DAY = 86400_000
type Row = { id: string; title: string; body: string; due: string; priority: 0 | 1 | 2; status: TaskStatus; people: number[]; team_id: string; steps: { text: string; done: boolean }[]; user_id: number; at: number; done_at: number | null }
const read = (r: any): Row => ({ ...r, people: JSON.parse(r.people), steps: JSON.parse(r.steps) })
const brief = (p: { id: number; username: string; displayName: string; avatar: string }) => ({ id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar })

export function taskRoutes(ws: Hono<Env>) {
  const inTeam = (c: Ctx, id: string) => !!id && c.get('me').tokens.includes('g:' + id)
  const edits = (c: Ctx, r: Row) => can(c, 'tasks.manage') || r.user_id === c.get('me').id || (!!r.team_id && headOf(c).includes(r.team_id))
  const has = (c: Ctx, r: Row) => r.people.includes(c.get('me').id)
  /** `team` is read once for a whole list. */
  const sees = (c: Ctx, r: Row, team: ReturnType<typeof staff>) => edits(c, r) || has(c, r) || inTeam(c, r.team_id) || team.some((p) => r.people.includes(p.id) && leads(c, p))
  const one = (c: Ctx): Row => { const r = get('SELECT * FROM tasks WHERE id=? AND wid=?', c.req.param('id') ?? '', c.get('w').id), x = r && read(r); return x && sees(c, x, staff(c.get('w').id)) ? x : fail('That task does not exist.', 404) }

  ws.get('/tasks', (c) => {
    const w = c.get('w'), me = c.get('me'), team = staff(w.id), known = new Map(team.map((p) => [p.id, brief(p)])), teams = new Map(readTeams(w.id).map((t) => [t.id, { id: t.id, name: t.name, color: t.color }]))
    const author = (id: number) => { const u = known.get(id); if (u) return u; const x = get('SELECT * FROM users WHERE id=?', id)!; return { id, username: x.username as string, displayName: x.display_name as string, avatar: x.avatar as string } }
    return c.json(all("SELECT * FROM tasks WHERE wid=? AND (status<>'done' OR done_at>?) ORDER BY status='done', due='', due, priority DESC, at DESC LIMIT 600", w.id, Date.now() - 30 * DAY).map(read).filter((r) => sees(c, r, team)).map((r): Task => ({
      id: r.id, title: r.title, body: r.body, due: r.due, priority: r.priority, status: r.status, people: r.people.flatMap((id) => known.get(id) ?? []), team: teams.get(r.team_id) ?? null, steps: r.steps, author: author(r.user_id), at: r.at, doneAt: r.done_at,
      mine: has(c, r), canEdit: edits(c, r), canMove: edits(c, r) || has(c, r), canTake: !r.people.length && r.status !== 'done' && (inTeam(c, r.team_id) || (me.isOwner && !!r.team_id)),
    })))
  })
  /** Who this person can give tasks to. Anyone can write their own. */
  const reach = (c: Ctx) => { const every = can(c, 'tasks.manage'), me = c.get('me'); return staff(c.get('w').id).filter((p) => every || p.id === me.id || leads(c, p)) }
  const teamsFor = (c: Ctx) => { const run = headOf(c); return readTeams(c.get('w').id).filter((t) => can(c, 'tasks.manage') || run.includes(t.id)) }
  ws.get('/tasks/people', (c) => c.json({ people: reach(c).map(brief), teams: teamsFor(c).map((t) => ({ id: t.id, name: t.name, color: t.color })) }))

  const input = async (c: Ctx, old?: Row) => {
    const v = await c.req.json(), may = new Set(reach(c).map((p) => p.id)), people = [...new Set(list(v.people ?? [], 'People', 50).map(Number))], team = str(v.teamId ?? '', 'Department', 40, 0)
    if (people.some((id) => !may.has(id) && !old?.people.includes(id))) fail('You can only give tasks to yourself and to your people.', 403)
    if (team && team !== old?.team_id && !teamsFor(c).some((t) => t.id === team)) fail('You can only give tasks to departments you run.', 403)
    if (!people.length && !team) fail('Choose who it is for.')
    const steps = list(v.steps ?? [], 'Steps', 40).map((x: any) => ({ text: str(x?.text, 'Step', 200), done: !!x?.done }))
    return { title: str(v.title, 'Title', 140), body: str(v.body ?? '', 'Text', 5000, 0), due: v.due ? date(v.due, 'Date') : '', priority: +oneOf(String(v.priority ?? 0), ['0', '1', '2'], 'Priority'), people, team, steps }
  }
  /** Everyone who gets it now and didn't have it before. */
  const hand = (c: Ctx, id: string, d: Awaited<ReturnType<typeof input>>, old?: Row) => {
    const w = c.get('w'), whole = !d.people.length && d.team && d.team !== old?.team_id
    tell(w.id, whole ? staff(w.id).filter((p) => p.tokens.includes('g:' + d.team)).map((p) => p.id) : d.people.filter((x) => !old?.people.includes(x)), 'task', { who: c.get('me').displayName, title: d.title }, 'task:' + id, c.get('me').id)
  }
  ws.post('/tasks', async (c) => {
    const d = await input(c), id = newId(), w = c.get('w')
    if (get("SELECT COUNT(*) n FROM tasks WHERE wid=? AND user_id=? AND status<>'done'", w.id, c.get('me').id)!.n >= 300) fail('You have too many open tasks. Finish or delete some first.')
    run('INSERT INTO tasks(id,wid,title,body,due,priority,status,people,team_id,steps,user_id,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id, w.id, d.title, d.body, d.due, d.priority, 'todo', JSON.stringify(d.people), d.team, JSON.stringify(d.steps), c.get('me').id, Date.now())
    hand(c, id, d)
    return c.json({ id })
  })
  ws.put('/tasks/:id', async (c) => {
    const r = one(c)
    if (!edits(c, r)) fail('Only whoever wrote it can change it.', 403)
    const d = await input(c, r)
    run('UPDATE tasks SET title=?,body=?,due=?,priority=?,people=?,team_id=?,steps=?,reminded=CASE WHEN due=? THEN reminded ELSE 0 END WHERE id=?', d.title, d.body, d.due, d.priority, JSON.stringify(d.people), d.team, JSON.stringify(d.steps), d.due, r.id)
    hand(c, r.id, d, r)
    return c.json({ id: r.id })
  })
  ws.patch('/tasks/:id', async (c) => {
    const r = one(c), v = await c.req.json(), me = c.get('me')
    if (v.take) {
      if (r.people.length || !inTeam(c, r.team_id) && !(me.isOwner && r.team_id)) fail('Someone already has it.', 409)
      run('UPDATE tasks SET people=? WHERE id=?', JSON.stringify([me.id]), r.id)
      return c.json({ ok: true })
    }
    if (!edits(c, r) && !has(c, r)) fail('Only whoever has the task can move it.', 403)
    if (v.step !== undefined) {
      const i = Number(v.step.i), s = r.steps[i] ?? fail('That step no longer exists.', 409)
      if (s.text !== v.step.text) fail('Someone changed the steps. Try again.', 409)
      s.done = !!v.step.done; run('UPDATE tasks SET steps=? WHERE id=?', JSON.stringify(r.steps), r.id)
    }
    if (v.status !== undefined) {
      const status = oneOf(v.status, ['todo', 'doing', 'done'] as const, 'Status')
      if (status === r.status) return c.json({ ok: true })
      run('UPDATE tasks SET status=?, done_at=? WHERE id=?', status, status === 'done' ? Date.now() : null, r.id)
      if (status === 'done') tell(c.get('w').id, [r.user_id], 'task-done', { who: me.displayName, title: r.title }, 'task:' + r.id, me.id)
    }
    return c.json({ ok: true })
  })
  ws.delete('/tasks/:id', (c) => {
    const r = one(c)
    if (!edits(c, r)) fail('Only whoever wrote it can delete it.', 403)
    run('DELETE FROM tasks WHERE id=?', r.id); audit(c, 'Deleted a task', r.title)
    return c.json({ ok: true })
  })
}
/** Reminds each person once, from the day before it is due. */
export function remindTasks() {
  for (const w of all('SELECT id, timezone FROM workspaces')) {
    const soon = localDay(w.timezone, Date.now() + DAY).iso
    for (const r of all("SELECT * FROM tasks WHERE wid=? AND status<>'done' AND due<>'' AND due<=? AND reminded=0", w.id, soon).map(read)) {
      run('UPDATE tasks SET reminded=1 WHERE id=?', r.id)
      tell(w.id, r.people, 'task-due', { title: r.title, due: r.due }, 'task:' + r.id)
      changed(w.id, 'tasks')
    }
  }
}
