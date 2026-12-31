// The day of one person in one request: what is coming and what is waiting for them.
import type { Hono } from 'hono'
import type { CourseCard } from '../shared/courses.ts'
import type { Task } from '../shared/tasks.ts'
import type { Today, TodayItem } from '../shared/today.ts'
import { all } from './db.ts'
import { localDay } from './time.ts'
import type { Ctx, Env } from './workspace.ts'

const DAY = 86400_000
/** `ask` calls our own API as this same person, so what they can see is decided in one place only. */
export function todayRoutes(ws: Hono<Env>, ask: (c: Ctx, path: string) => Promise<any[] | null>) {
  ws.get('/today', async (c) => {
    const w = c.get('w'), me = c.get('me').id, now = Date.now(), today = localDay(w.timezone).iso, soon = localDay(w.timezone, now + 2 * DAY).iso
    const [sessions, tasks, policies, courses, quotas, notices, proposals, forms, marks, cases] = await Promise.all(['/sessions', '/tasks', '/docs?kind=policy', '/courses', '/quotas?scope=mine', '/notices?view=review', '/proposals', '/forms', '/quotas?scope=team', '/cases'].map((p) => ask(c, p)))
    const types = new Map(all('SELECT id, name FROM session_types WHERE wid=?', w.id).map((r) => [r.id, r.name as string])), items: TodayItem[] = [], counts: Record<string, number> = {}
    for (const s of sessions ?? []) {
      const mine = s.claims.find((k: any) => k.person.id === me)
      if ((s.host.id === me || mine) && s.start + s.minutes * 60_000 > now && s.start < now + 36 * 3600_000) items.push({ kind: 'session', id: s.id, at: s.start, minutes: s.minutes, title: s.title || (types.get(s.typeId) ?? ''), typeId: s.typeId, host: s.host.id === me, slot: mine?.slot ?? '' })
    }
    const mine = ((tasks ?? []) as Task[]).filter((x) => x.mine && x.status !== 'done'), pressing = mine.filter((x) => (x.due && x.due <= soon) || x.priority === 2)
    for (const x of pressing.sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || b.priority - a.priority)) items.push({ kind: 'task', id: x.id, title: x.title, due: x.due, late: !!x.due && x.due < today, priority: x.priority })
    counts.tasks = mine.filter((x) => x.due && x.due <= today).length

    const decide = (proposals ?? []).filter((x) => x.canDecide), away = (notices ?? []).filter((x) => x.status === 'pending'), unmarked = new Set((marks ?? []).filter((q) => q.endsAt < now + 2 * DAY).flatMap((q) => q.people.filter((p: any) => p.canMark && !p.mark && !p.away).map((p: any) => p.person.id)))
    const waiting = (cases ?? []).filter((x) => x.canAttend && x.status === 'open' && (!x.assignee || x.assignee.id === me))
    if (waiting.length) items.push({ kind: 'cases', id: 'cases', n: waiting.length, who: waiting[0].title })
    counts.cases = waiting.length; counts.quotas = unmarked.size
    if (decide.length) items.push({ kind: 'proposals', id: 'proposals', n: decide.length, who: decide[0].person.displayName })
    if (away.length) items.push({ kind: 'notices', id: 'notices', n: away.length, who: away[0].person.displayName })
    if (unmarked.size) items.push({ kind: 'marks', id: 'marks', n: unmarked.size, who: '' })
    for (const f of forms ?? []) if (f.canReview && f.pending) items.push({ kind: 'form', id: f.id, title: f.name, n: f.pending })
    counts.discipline = decide.length; counts.notices = away.length; counts.applications = (forms ?? []).reduce((a, f) => a + (f.canReview ? f.pending : 0), 0)

    const unsigned = (policies ?? []).filter((d) => !d.signed)
    for (const d of unsigned) items.push({ kind: 'sign', id: d.id, title: d.title })
    counts.policies = unsigned.length
    for (const q of quotas ?? []) { const p = q.people.find((x: any) => x.person.id === me); if (p && !p.away && q.metric !== 'manual' && p.value < q.target) items.push({ kind: 'quota', id: q.id, title: q.name, metric: q.metric, value: p.value, target: q.target, endsAt: q.endsAt }) }
    for (const x of ((courses ?? []) as CourseCard[]).filter((x) => x.open && x.state === 'started')) items.push({ kind: 'course', id: x.id, title: x.name, done: x.done, total: x.lessons + +x.exam })
    return c.json({ items: items.slice(0, 40), counts } satisfies Today)
  })
}
