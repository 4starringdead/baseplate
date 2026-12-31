// The week of the whole team in one page, ready every Monday.
import type { Hono } from 'hono'
import type { Report } from '../shared/report.ts'
import type { Person, Quota, Workspace } from '../shared/types.ts'
import { all, get, run } from './db.ts'
import { limit } from './auth.ts'
import { date, fail, ids } from './input.ts'
import { tell } from './live.ts'
import { localDay, localMidnight, period } from './time.ts'
import { allowed, audit, can, need, readWorkspace, staff, type Ctx, type Env } from './workspace.ts'
import { fits } from './access.ts'

const DAY = 86400_000, WEEK = 7 * DAY
type Member = ReturnType<typeof staff>[number]
export type Progress = (w: Workspace, people: Member[], c?: Ctx, shift?: number) => (Quota & { people: { person: Person; value: number; mark?: unknown }[] })[]
type Settings = { on: boolean; roles: string[]; sent: string }
export const reportSettings = (wid: string): Settings => ({ on: true, roles: [], sent: '', ...JSON.parse(get('SELECT report FROM workspaces WHERE id=?', wid)!.report || '{}') })
const brief = (p: Person): Person => ({ id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar })
/** Whoever was away for some of those days. */
export const awayIn = (wid: string, a: string, b: string) => new Set(all("SELECT user_id FROM notices WHERE wid=? AND status='approved' AND start<=? AND end>=?", wid, b, a).map((r) => r.user_id as number))

export function reportRoutes(ws: Hono<Env>, tools: { minutes: (wid: string, from: number, to: number) => Map<number, number>; progress: Progress }) {
  const build = (c: Ctx): Report => {
    need(c, 'activity.all')
    const w = c.get('w'), asked = c.req.query('week'), today = localDay(w.timezone), monday = Date.UTC(today.y, today.m, today.d) - today.weekday * DAY
    const shift = asked ? Math.floor((Date.parse(date(asked, 'Date')) - monday) / WEEK) : -1
    if (shift > 0) fail('That week has not come yet.')
    if (shift < -260) fail('That week is too long ago.')
    const now = Date.now(), [from, end] = period(w.timezone, 'week', now, shift), to = Math.min(end, now), [pf] = period(w.timezone, 'week', now, shift - 1), pt = shift ? from : pf + (now - from)
    const a = localDay(w.timezone, from).iso, b = localDay(w.timezone, end - 1).iso, team = staff(w.id), known = new Map(team.map((p) => [p.id, brief(p)])), away = awayIn(w.id, a, b)
    const mins = tools.minutes(w.id, from, to), sum = (m: Map<number, number>) => [...m.values()].reduce((x, y) => x + y, 0), count = (sql: string, ...v: (string | number)[]) => get(sql, w.id, ...v)!.n as number
    const start = new Date(Date.parse(a)), edge = Array.from({ length: 8 }, (_, i) => localMidnight(w.timezone, start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + i))
    return {
      from: a, to: b, shift, running: shift === 0, minutes: sum(mins), minutesBefore: sum(tools.minutes(w.id, pf, pt)), active: team.filter((p) => mins.get(p.id)).length, people: team.length,
      days: edge.slice(0, 7).map((d, i) => sum(tools.minutes(w.id, d, Math.min(edge[i + 1], Math.max(d, now))))),
      sessions: count('SELECT COUNT(*) n FROM sessions WHERE wid=? AND start>=? AND start<?', from, to), sessionsBefore: count('SELECT COUNT(*) n FROM sessions WHERE wid=? AND start>=? AND start<?', pf, pt),
      claims: count('SELECT COUNT(*) n FROM claims k JOIN sessions s ON s.id=k.session_id WHERE s.wid=? AND s.start>=? AND s.start<?', from, to),
      absent: all("SELECT k.user_id u, COUNT(*) n FROM claims k JOIN sessions s ON s.id=k.session_id WHERE s.wid=? AND s.start>=? AND s.start<? AND k.state='absent' GROUP BY k.user_id ORDER BY n DESC", w.id, from, to).flatMap((r) => (known.has(r.u) ? [{ person: known.get(r.u)!, n: r.n as number }] : [])),
      quotas: tools.progress(w, team, undefined, shift).filter((q) => q.period === 'week' && (get('SELECT at FROM quotas WHERE id=?', q.id)?.at ?? 0) < end).map((q) => {
        // A quota done by hand that nobody marked is not a quota someone missed.
        const due = q.people.filter((x) => x.value >= q.target || (!away.has(x.person.id) && (q.metric !== 'manual' || x.mark)))
        return { name: q.name, done: due.filter((x) => x.value >= q.target).length, total: due.length, missed: due.filter((x) => x.value < q.target).map((x) => brief(x.person)) }
      }).filter((q) => q.total),
      top: [...mins].filter(([id, n]) => known.has(id) && n > 0).sort((x, y) => y[1] - x[1]).slice(0, 5).map(([id, minutes]) => ({ person: known.get(id)!, minutes })),
      hosts: all('SELECT host_id u, COUNT(*) n FROM sessions WHERE wid=? AND start>=? AND start<? GROUP BY host_id ORDER BY n DESC', w.id, from, to).filter((r) => known.has(r.u)).slice(0, 5).map((r) => ({ person: known.get(r.u)!, n: r.n as number })),
      idle: mins.size ? team.filter((p) => !mins.get(p.id) && !away.has(p.id)).map(brief) : [], away: team.filter((p) => away.has(p.id)).length,
      joined: all('SELECT user_id u FROM staff_seen WHERE wid=? AND at>=? AND at<?', w.id, from, end).flatMap((r) => known.get(r.u) ?? []),
      ranks: all("SELECT user_id u, body FROM staff_log WHERE wid=? AND kind='rank' AND at>=? AND at<? ORDER BY at", w.id, from, end).flatMap((r) => (known.has(r.u) ? [{ person: known.get(r.u)!, text: r.body as string }] : [])),
      courses: all('SELECT p.user_id u, c.name FROM course_people p JOIN courses c ON c.id=p.course_id WHERE c.wid=? AND p.passed_at>=? AND p.passed_at<?', w.id, from, end).flatMap((r) => (known.has(r.u) ? [{ person: known.get(r.u)!, name: r.name as string }] : [])),
      tasks: count("SELECT COUNT(*) n FROM tasks WHERE wid=? AND status='done' AND done_at>=? AND done_at<?", from, end),
      sanctions: can(c, 'staff.sanction') || can(c, 'staff.notes') ? all('SELECT user_id u, name FROM sanctions WHERE wid=? AND at>=? AND at<? AND revoked_at IS NULL', w.id, from, end).flatMap((r) => (known.has(r.u) ? [{ person: known.get(r.u)!, name: r.name as string }] : [])) : null,
    }
  }
  ws.get('/report', (c) => c.json(build(c)))
  ws.get('/report/settings', (c) => { need(c, 'permissions'); const { on, roles } = reportSettings(c.get('w').id); return c.json({ on, roles }) })
  ws.put('/report/settings', async (c) => {
    need(c, 'permissions')
    const v = await c.req.json(), old = reportSettings(c.get('w').id)
    run('UPDATE workspaces SET report=? WHERE id=?', JSON.stringify({ on: !!v.on, roles: ids(v.roles), sent: old.sent } satisfies Settings), c.get('w').id)
    audit(c, 'Changed who gets the weekly report')
    return c.json({ ok: true })
  })
  ws.get('/report/pdf', async (c) => {
    const r = build(c), w = c.get('w'), es = w.language === 'es', L = (en: string, sp: string) => (es ? sp : en)
    limit(c, 'pdf', 20)
    const day = (iso: string, long = false) => new Intl.DateTimeFormat(w.language, { timeZone: 'UTC', day: 'numeric', month: 'long', ...(long && { year: 'numeric' }) }).format(Date.parse(iso)), time = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`)
    const safe = (s: string) => s.replace(/([\\`*_[\]<>|#~])/g, '\\$1'), names = (l: Person[]) => l.map((p) => safe(p.displayName)).join(', '), list = (title: string, rows: string[]) => (rows.length ? `## ${title}\n\n${rows.map((x) => `- ${x}`).join('\n')}\n\n` : '')
    const change = (now: number, was: number) => { if (!was) return ''; const n = Math.round(((now - was) / was) * 100); return ` (${n > 0 ? '+' : ''}${n} % ${L('on the week before', 'respecto a la semana anterior')})` }
    const body = `| ${L('Time played', 'Tiempo jugado')} | ${L('Active people', 'Personas activas')} | ${L('Sessions', 'Sesiones')} | ${L('Tasks finished', 'Tareas terminadas')} |\n|---|---|---|---|\n| **${time(r.minutes)}**${change(r.minutes, r.minutesBefore)} | **${r.active}** ${L('of', 'de')} ${r.people} | **${r.sessions}**${change(r.sessions, r.sessionsBefore)} | **${r.tasks}** |\n\n`
      + (r.quotas.length ? `## ${L('Quotas', 'Cuotas')}\n\n| ${L('Quota', 'Cuota')} | ${L('Met', 'Cumplida')} | ${L('Not met by', 'No la cumplen')} |\n|---|---|---|\n${r.quotas.map((q) => `| ${safe(q.name)} | ${q.done} ${L('of', 'de')} ${q.total} | ${names(q.missed) || '–'} |`).join('\n')}\n\n` : '')
      + list(L('Who played the most', 'Quién ha jugado más'), r.top.map((x) => `**${safe(x.person.displayName)}**: ${time(x.minutes)}`)) + list(L('Who hosted the most', 'Quién ha organizado más'), r.hosts.map((x) => `**${safe(x.person.displayName)}**: ${x.n}`))
      + list(L('Had a spot and did not come', 'Tenían plaza y no fueron'), r.absent.map((x) => `**${safe(x.person.displayName)}**: ${x.n}`))
      + (r.idle.length ? `## ${L('Nobody has seen them this week', 'Esta semana no han jugado')}\n\n${names(r.idle)}\n\n` : '') + (r.joined.length ? `## ${L('New in the team', 'Nuevos en el equipo')}\n\n${names(r.joined)}\n\n` : '')
      + list(L('Rank changes', 'Cambios de rango'), r.ranks.map((x) => `**${safe(x.person.displayName)}**: ${safe(x.text)}`)) + list(L('Courses passed', 'Cursos aprobados'), r.courses.map((x) => `**${safe(x.person.displayName)}**: ${safe(x.name)}`)) + list(L('Sanctions', 'Sanciones'), (r.sanctions ?? []).map((x) => `**${safe(x.person.displayName)}**: ${safe(x.name)}`))
    const { documentPdf } = await import('./pdf.ts'), pdf = await documentPdf({ title: L('Weekly report', 'Informe semanal'), body, url: '', by: L(`${day(r.from)} to ${day(r.to, true)}`, `Del ${day(r.from)} al ${day(r.to, true)}`), company: w.name, logo: w.theme.logo, accent: w.theme.accent, language: w.language })
    return c.body(new Uint8Array(pdf), 200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="report-${r.from}.pdf"` })
  })
}

/** Every Monday from 9:00, in the time of each company. */
export function sendReports(now = Date.now()) {
  for (const row of all('SELECT * FROM workspaces')) {
    const w = readWorkspace(row), s = reportSettings(w.id), d = localDay(w.timezone, now), [monday] = period(w.timezone, 'week', now), iso = localDay(w.timezone, monday).iso
    if (s.sent === iso || (d.weekday === 0 && now < monday + 9 * 3600_000)) continue
    run('UPDATE workspaces SET report=? WHERE id=?', JSON.stringify({ ...s, sent: iso }), w.id)
    // The first time, or if the server was off that Monday, there is nothing to announce late.
    if (!s.on || !s.sent || d.weekday !== 0) continue
    const last = localDay(w.timezone, period(w.timezone, 'week', now, -1)[0]).iso
    tell(w.id, staff(w.id).filter((p) => p.can('activity.all') && (p.can('admin') || fits(p.tokens, s.roles))).map((p) => p.id), 'report', { from: last }, 'report:' + last)
  }
}
