// Sessions: scheduling, the ones that repeat, spots, the waiting list and who really came.
import type { Hono } from 'hono'
import { CAME, DEFAULT_ATTENDANCE, type Attendance, type Repeat } from '../shared/sessions.ts'
import { all, get, newId, run, tx } from './db.ts'
import { color, date, fail, int, list, oneOf, str } from './input.ts'
import { changed, tell } from './live.ts'
import { miniExtra, miniText } from './mini.ts'
import { localDay, localTime } from './time.ts'
import { audit, can, need, notify, staff, type Ctx, type Env } from './workspace.ts'

const DAY = 86400_000, MIN = 60_000, AHEAD = 28
const person = (r: any) => ({ id: r.user_id ?? r.id, username: r.username, displayName: r.display_name, avatar: r.avatar })
/** Someone who claimed a spot and didn't come doesn't count as having attended. */
export const ATTENDED = "k.state NOT IN ('absent','excused')"
export const readAttendance = (wid: string): Attendance => ({ ...DEFAULT_ATTENDANCE, ...JSON.parse(get('SELECT attendance FROM workspaces WHERE id=?', wid)?.attendance || '{}') })

// ---------- The ones that repeat ----------
type Series = { id: string; wid: string; type_id: string; title: string; minutes: number; extra: string; host_id: number; days: number[]; time: string; every: number; since: string; until: string; made: string }
const readSeries = (r: any): Series => ({ ...r, days: JSON.parse(r.days) })
const plus = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10)
const weekday = (iso: string) => (new Date(iso).getUTCDay() + 6) % 7
const mondayOf = (iso: string) => plus(iso, -weekday(iso))
/** Is there one on that day? Every other week is counted from the week it began. */
const falls = (s: Pick<Series, 'days' | 'every' | 'since' | 'until'>, iso: string) => iso >= s.since && (!s.until || iso <= s.until) && s.days.includes(weekday(iso)) && Math.round((Date.parse(mondayOf(iso)) - Date.parse(mondayOf(s.since))) / (7 * DAY)) % s.every === 0
const at = (tz: string, iso: string, time: string) => { const [y, m, d] = iso.split('-').map(Number), [h, min] = time.split(':').map(Number); return localTime(tz, y, m - 1, d, h, min) }
const clockOf = (tz: string, ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(ms)
const put = (s: Series, tz: string, iso: string) => run('INSERT INTO sessions(id,wid,type_id,title,start,minutes,extra,host_id,series_id) VALUES(?,?,?,?,?,?,?,?,?)', newId(), s.wid, s.type_id, s.title, at(tz, iso, s.time), s.minutes, s.extra, s.host_id, s.id)
/** Creates the sessions of the next four weeks that are not there yet. A deleted one doesn't come back. */
export function makeSessions(now = Date.now(), only = '') {
  for (const r of all('SELECT s.*, w.timezone FROM session_series s JOIN workspaces w ON w.id=s.wid WHERE s.id=? OR ?', only, +!only)) {
    const s = readSeries(r), end = plus(localDay(r.timezone, now).iso, AHEAD)
    if (s.made >= end) continue
    const host = staff(s.wid).find((p) => p.id === s.host_id)
    if (!host || !(host.can('sessions.host') || host.can('sessions.manage'))) continue // It waits until they can host again.
    let n = 0
    tx(() => { for (let d = plus(s.made, 1); d <= end; d = plus(d, 1)) if (falls(s, d) && at(r.timezone, d, s.time) > now) { put(s, r.timezone, d); n++ } run('UPDATE session_series SET made=? WHERE id=?', end, s.id) })
    if (n) changed(s.wid, 'sessions')
  }
}

// ---------- The waiting list ----------
/** Gives the free spots of a session to whoever is waiting, in order. */
function fillSpots(wid: string, id: string) {
  const s = get('SELECT s.start, s.minutes, s.title, t.name, t.slots FROM sessions s JOIN session_types t ON t.id=s.type_id WHERE s.id=?', id)
  if (!s || s.start + s.minutes * MIN < Date.now()) return
  const queue = all('SELECT * FROM waitlist WHERE session_id=? ORDER BY at, rowid', id)
  if (!queue.length) return
  const team = new Map(staff(wid).map((p) => [p.id, p]))
  for (const slot of JSON.parse(s.slots) as { name: string; count: number }[]) for (const q of queue.filter((x) => x.slot === slot.name)) {
    if (!team.get(q.user_id)?.can('sessions.claim')) { run('DELETE FROM waitlist WHERE session_id=? AND user_id=?', id, q.user_id); continue }
    if (get('SELECT COUNT(*) n FROM claims WHERE session_id=? AND slot=?', id, slot.name)!.n >= slot.count) break
    run('DELETE FROM waitlist WHERE session_id=? AND user_id=?', id, q.user_id)
    run('INSERT INTO claims(session_id,slot,user_id) VALUES(?,?,?)', id, slot.name, q.user_id)
    tell(wid, [q.user_id], 'spot', { slot: slot.name, name: s.title || s.name, at: String(s.start) }, 'session:' + id)
  }
}

// ---------- Who came ----------
type Seen = { state: 'came' | 'late' | 'absent'; minutes: number }
/** What the game says about someone during a session. */
function seen(wid: string, user: number, from: number, to: number, place: string, rule: Attendance): Seen {
  const visits = all('SELECT start, end FROM activity WHERE wid=? AND user_id=? AND end>? AND start<? AND author_id IS NULL AND (?=\'\' OR place=?) ORDER BY start', wid, user, from, to, place, place)
  const ms = visits.reduce((n, v) => n + Math.min(v.end, to) - Math.max(v.start, from), 0), minutes = Math.round(ms / MIN)
  if (!visits.length || ms < ((to - from) * rule.least) / 100) return { state: 'absent', minutes }
  return { state: visits[0].start > from + rule.late * MIN ? 'late' : 'came', minutes }
}
/** Looks at the sessions that ended a while ago. Only the ones where the game was sending activity: without it, nobody is marked. */
export function checkAttendance(now = Date.now()) {
  for (const s of all('SELECT s.*, t.name, t.place, w.timezone FROM sessions s JOIN session_types t ON t.id=s.type_id JOIN workspaces w ON w.id=s.wid WHERE s.checked_at IS NULL AND s.start+s.minutes*60000<? AND s.start>?', now - 15 * MIN, now - 3 * DAY)) {
    const end = s.start + s.minutes * MIN, rule = readAttendance(s.wid), claims = all('SELECT * FROM claims WHERE session_id=?', s.id)
    run('UPDATE sessions SET checked_at=? WHERE id=?', now, s.id)
    if (!rule.on || !claims.length || !get("SELECT 1 FROM activity WHERE wid=? AND end>? AND start<? AND author_id IS NULL AND (?='' OR place=?)", s.wid, s.start, end, s.place, s.place)) continue
    const day = localDay(s.timezone, s.start).iso, missed: number[] = []
    let came = 0
    for (const k of claims) {
      if (k.by_id) { if (k.state === 'came' || k.state === 'late') came++; continue } // Marked by hand: that stays.
      const x = seen(s.wid, k.user_id, s.start, end, s.place, rule), away = x.state === 'absent' && get("SELECT 1 FROM notices WHERE wid=? AND user_id=? AND status='approved' AND start<=? AND end>=?", s.wid, k.user_id, day, day)
      run('UPDATE claims SET state=?, minutes=? WHERE session_id=? AND user_id=?', away ? 'excused' : x.state, x.minutes, s.id, k.user_id)
      if (x.state !== 'absent') came++; else if (!away) missed.push(k.user_id)
    }
    const data = { name: s.title || s.name, at: String(s.start) }
    tell(s.wid, missed, 'absent', data, 'session:' + s.id)
    tell(s.wid, [s.host_id], 'attendance', { ...data, came: String(came), total: String(claims.length) }, 'session:' + s.id)
    changed(s.wid, 'sessions')
  }
}

export function sessionRoutes(ws: Hono<Env>) {
  const titleOf = (s: any) => s.title || get('SELECT name FROM session_types WHERE id=?', s.type_id)?.name || ''
  const claimers = (id: string) => all('SELECT user_id FROM claims WHERE session_id=? UNION SELECT user_id FROM waitlist WHERE session_id=?', id, id).map((r) => r.user_id as number)
  /** Tells whoever had a spot in a session that has not happened yet. */
  const warn = (c: Ctx, s: any, kind: 'session-off' | 'session-moved', start = s.start) => { if (s.start > Date.now()) tell(c.get('w').id, claimers(s.id), kind, { name: titleOf(s), at: String(s.start), to: String(start) }, kind === 'session-off' ? '' : 'session:' + s.id, c.get('me').id) }
  const view = (rows: any[]) => rows.map((r) => ({
    id: r.id, typeId: r.type_id, title: r.title, start: r.start, minutes: r.minutes, extra: JSON.parse(r.extra), host: person({ ...r, id: r.host_id }), checked: !!r.checked_at,
    claims: all('SELECT k.*, u.username, u.display_name, u.avatar, b.display_name by_name FROM claims k JOIN users u ON u.id=k.user_id LEFT JOIN users b ON b.id=k.by_id WHERE session_id=? ORDER BY k.rowid', r.id).map((k) => ({ slot: k.slot, person: person(k), state: k.state, minutes: k.minutes, by: k.by_name ?? '' })),
    waiting: all('SELECT q.*, u.username, u.display_name, u.avatar FROM waitlist q JOIN users u ON u.id=q.user_id WHERE session_id=? ORDER BY q.at, q.rowid', r.id).map((q) => ({ slot: q.slot, person: person(q) })),
    repeat: r.days ? { days: JSON.parse(r.days), every: r.every, until: r.until } : null,
  }))
  const SELECT = 'SELECT s.*, u.username, u.display_name, u.avatar, e.days, e.every, e.until FROM sessions s JOIN users u ON u.id=s.host_id LEFT JOIN session_series e ON e.id=s.series_id'
  ws.get('/sessions', (c) => {
    need(c, 'sessions.view')
    const from = Number(c.req.query('from')) || Date.now() - 2 * 3600_000, to = Number(c.req.query('to')) || from + 30 * DAY
    return c.json(view(all(`${SELECT} WHERE s.wid=? AND s.start>=? AND s.start<? ORDER BY s.start LIMIT 200`, c.get('w').id, from, to)))
  })
  ws.get('/sessions/:id', (c) => { need(c, 'sessions.view'); return c.json(view(all(`${SELECT} WHERE s.wid=? AND s.id=?`, c.get('w').id, c.req.param('id')))[0] ?? fail('That session no longer exists.', 404)) })
  const input = (c: Ctx, v: any) => {
    const wid = c.get('w').id
    if (!get('SELECT 1 FROM session_types WHERE id=? AND wid=?', String(v.typeId), wid)) fail('Choose a type of session.')
    return { type: String(v.typeId), title: miniText(wid, 'session', 'title', v.title, 'Title', 100), start: int(v.start, 'Date', Date.now() - 365 * DAY, Date.now() + 730 * DAY), minutes: int(v.minutes, 'Length', 5, 1440), extra: miniExtra(wid, 'session', v.extra) }
  }
  const repeatOf = (v: any, iso: string): Repeat | null => {
    if (!v) return null
    const days = [...new Set(list(v.days, 'Days', 7).map((d) => int(d, 'Day', 0, 6)))].sort(), until = v.until ? date(v.until, 'Date') : ''
    if (!days.length) fail('Choose at least one day of the week.')
    if (until && until < iso) fail('It can’t end before it begins.')
    return { days, every: int(v.every ?? 1, 'Weeks', 1, 4), until }
  }
  ws.post('/sessions', async (c) => {
    if (!can(c, 'sessions.manage')) need(c, 'sessions.host')
    const v = await c.req.json(), s = input(c, v), w = c.get('w'), me = c.get('me').id, iso = localDay(w.timezone, s.start).iso, rep = repeatOf(v.repeat, iso), id = newId()
    if (rep) {
      if (s.start < Date.now()) fail('The first one has to be in the future.')
      if (get('SELECT COUNT(*) n FROM session_series WHERE wid=?', w.id)!.n >= 100) fail('There are too many sessions that repeat.')
    }
    tx(() => {
      // The first one is on the day they chose, even if it isn't one of the days it repeats.
      const series = rep ? newId() : ''
      if (rep) run('INSERT INTO session_series(id,wid,type_id,title,minutes,extra,host_id,days,time,every,since,until,made) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', series, w.id, s.type, s.title, s.minutes, s.extra, me, JSON.stringify(rep.days), clockOf(w.timezone, s.start), rep.every, iso, rep.until, iso)
      run('INSERT INTO sessions(id,wid,type_id,title,start,minutes,extra,host_id,series_id) VALUES(?,?,?,?,?,?,?,?,?)', id, w.id, s.type, s.title, s.start, s.minutes, s.extra, me, series)
      if (v.template) run('INSERT INTO session_templates(id,wid,name,type_id,title,minutes) VALUES(?,?,?,?,?,?)', newId(), w.id, str(v.template, 'Name', 60), s.type, s.title, s.minutes)
    })
    if (rep) makeSessions(Date.now(), get('SELECT series_id FROM sessions WHERE id=?', id)!.series_id)
    notify(w, s.title || get('SELECT name FROM session_types WHERE id=?', s.type)!.name, `<t:${Math.floor(s.start / 1000)}:F>`)
    return c.json({ id })
  })
  const own = (c: Ctx) => {
    const s = get('SELECT * FROM sessions WHERE id=? AND wid=?', c.req.param('id')!, c.get('w').id) ?? fail('That session no longer exists.', 404)
    if (s.host_id === c.get('me').id) { if (!can(c, 'sessions.manage')) need(c, 'sessions.host') } else need(c, 'sessions.manage')
    return s
  }
  const following = (s: any) => all('SELECT * FROM sessions WHERE series_id=? AND start>=? AND start>? ORDER BY start', s.series_id, s.start, Date.now())
  /** With ?scope=next, this one and all the ones after it. */
  ws.put('/sessions/:id', async (c) => {
    const old = own(c), v = await c.req.json(), s = input(c, v), w = c.get('w'), next = c.req.query('scope') === 'next' && old.series_id
    if (!next) {
      // On its own from now on: changes to the others don't reach it. If its time changes, who came is looked at again.
      const moved = s.start !== old.start || s.minutes !== old.minutes
      run("UPDATE sessions SET type_id=?,title=?,start=?,minutes=?,extra=?,series_id='',checked_at=CASE WHEN ? THEN NULL ELSE checked_at END WHERE id=?", s.type, s.title, s.start, s.minutes, s.extra, +moved, old.id)
      if (s.start !== old.start) warn(c, old, 'session-moved', s.start)
      fillSpots(w.id, old.id)
      return c.json({ ok: true })
    }
    const series = readSeries(get('SELECT * FROM session_series WHERE id=?', old.series_id)), tz = w.timezone, day = localDay(tz, old.start).iso
    if (localDay(tz, s.start).iso !== day) fail('To move them to another day, change the days of the week.')
    if (old.start <= Date.now()) fail('That session has already begun. Change one that is still to come.')
    const rep = repeatOf(v.repeat ?? series, day)!, time = clockOf(tz, s.start), after: Series = { ...series, type_id: s.type, title: s.title, minutes: s.minutes, extra: s.extra, days: rep.days, every: rep.every, until: rep.until, time }
    const there = following(old)
    tx(() => {
      run('UPDATE session_series SET type_id=?,title=?,minutes=?,extra=?,days=?,every=?,until=?,time=? WHERE id=?', s.type, s.title, s.minutes, s.extra, JSON.stringify(rep.days), rep.every, rep.until, time, series.id)
      const byDay = new Map(there.map((x) => [localDay(tz, x.start).iso, x]))
      for (const [iso, x] of byDay) if (iso === day || falls(after, iso)) {
        const start = at(tz, iso, time)
        run('UPDATE sessions SET type_id=?,title=?,start=?,minutes=?,extra=? WHERE id=?', s.type, s.title, start, s.minutes, s.extra, x.id)
        if (start !== x.start) warn(c, x, 'session-moved', start)
      } else { warn(c, x, 'session-off'); run('DELETE FROM sessions WHERE id=?', x.id) }
      // Days it didn't have before. If it did and the session is missing, someone deleted it.
      for (let d = plus(day, 1); d <= series.made; d = plus(d, 1)) if (!byDay.has(d) && falls(after, d) && !falls(series, d)) put(after, tz, d)
    })
    for (const x of there) fillSpots(w.id, x.id)
    makeSessions(Date.now(), series.id)
    return c.json({ ok: true })
  })
  ws.delete('/sessions/:id', (c) => {
    const s = own(c), next = c.req.query('scope') === 'next' && s.series_id
    tx(() => {
      for (const x of next ? [s, ...following(s).filter((y) => y.id !== s.id)] : [s]) { warn(c, x, 'session-off'); run('DELETE FROM sessions WHERE id=?', x.id) }
      if (next) { run("UPDATE sessions SET series_id='' WHERE series_id=?", s.series_id); run('DELETE FROM session_series WHERE id=?', s.series_id) }
    })
    return c.json({ ok: true })
  })
  ws.post('/sessions/:id/claim', async (c) => {
    need(c, 'sessions.claim')
    const v = await c.req.json(), slot = v.slot as string | null, me = c.get('me').id, id = c.req.param('id'), w = c.get('w')
    const s = get('SELECT s.start, s.minutes, s.host_id, t.slots FROM sessions s JOIN session_types t ON t.id=s.type_id WHERE s.id=? AND s.wid=?', id, w.id) ?? fail('That session no longer exists.', 404)
    if (s.start + s.minutes * MIN < Date.now()) fail('This session is over.')
    let waits = false
    tx(() => {
      const had = get('SELECT slot FROM claims WHERE session_id=? AND user_id=?', id, me)?.slot
      if (slot !== null && had === slot) return
      if (slot !== null) {
        const def = (JSON.parse(s.slots) as { name: string; count: number }[]).find((x) => x.name === slot) ?? fail('That spot does not exist.'), full = get('SELECT COUNT(*) n FROM claims WHERE session_id=? AND slot=?', id, slot)!.n >= def.count
        if (full && !v.wait) fail('That spot has just been taken.', 409)
        waits = full
      }
      run('DELETE FROM claims WHERE session_id=? AND user_id=?', id, me)
      if (!waits || get('SELECT slot FROM waitlist WHERE session_id=? AND user_id=?', id, me)?.slot !== slot) run('DELETE FROM waitlist WHERE session_id=? AND user_id=?', id, me)
      if (slot === null) return
      if (waits) run('INSERT OR IGNORE INTO waitlist(session_id,slot,user_id,at) VALUES(?,?,?,?)', id, slot, me, Date.now())
      else run('INSERT INTO claims(session_id,slot,user_id) VALUES(?,?,?)', id, slot, me)
    })
    fillSpots(w.id, id)
    if (slot !== null && !waits) tell(w.id, [s.host_id], 'claim', { who: c.get('me').displayName, slot, at: String(s.start) }, 'session:' + id, me)
    return c.json({ waiting: waits })
  })
  /** Whoever hosts it, or manages sessions, says how it really went. */
  ws.put('/sessions/:id/attendance', async (c) => {
    const s = own(c), v = await c.req.json(), wid = c.get('w').id, me = c.get('me'), user = Number(v.userId), state = oneOf(v.state, CAME, 'Attendance')
    if (s.start > Date.now()) fail('It has not begun yet.')
    if (user === me.id && !me.isOwner) fail('Someone else has to mark you.', 403)
    if (!staff(wid).some((p) => p.id === user) && !get('SELECT 1 FROM claims WHERE session_id=? AND user_id=?', s.id, user)) fail('That person is not in the team.', 404)
    if (get('SELECT 1 FROM claims WHERE session_id=? AND user_id=?', s.id, user)) run('UPDATE claims SET state=?, by_id=? WHERE session_id=? AND user_id=?', state, me.id, s.id, user)
    else {
      const slots = JSON.parse(get('SELECT slots FROM session_types WHERE id=?', s.type_id)!.slots) as { name: string }[], slot = slots.find((x) => x.name === v.slot) ?? slots.at(-1)
      run('INSERT INTO claims(session_id,slot,user_id,state,by_id) VALUES(?,?,?,?,?)', s.id, slot?.name ?? '', user, state, me.id)
    }
    return c.json({ ok: true })
  })
  ws.get('/session-setup', (c) => {
    if (!can(c, 'sessions.manage') && !can(c, 'sessions.types')) need(c, 'sessions.host')
    const wid = c.get('w').id
    return c.json({ attendance: readAttendance(wid), games: all('SELECT place id, name FROM games WHERE wid=? ORDER BY name', wid), templates: all('SELECT id, name, type_id typeId, title, minutes FROM session_templates WHERE wid=? ORDER BY name', wid) })
  })
  ws.delete('/session-setup/templates/:id', (c) => { if (!can(c, 'sessions.manage')) need(c, 'sessions.types'); run('DELETE FROM session_templates WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id); return c.json({ ok: true }) })
  ws.put('/session-types', async (c) => {
    need(c, 'sessions.types')
    const v = await c.req.json(), want = list(v.types, 'Types', 30), wid = c.get('w').id
    tx(() => {
      const keep = new Set(want.map((t) => t.id))
      for (const t of all('SELECT id FROM session_types WHERE wid=?', wid)) if (!keep.has(t.id)) run('DELETE FROM session_types WHERE id=?', t.id)
      for (const t of want) {
        const slots = list(t.slots, 'Spots', 12).map((s) => ({ name: str(s.name, 'Spot', 40), count: int(s.count, 'Spots', 1, 200) })), place = String(t.place ?? '')
        if (new Set(slots.map((s) => s.name)).size !== slots.length) fail('Two spots share the same name.')
        if (place && !get('SELECT 1 FROM games WHERE wid=? AND place=?', wid, place)) fail('That game is not connected.')
        const vals = [str(t.name, 'Name', 60), color(t.color), JSON.stringify(slots), place] as const
        if (t.id && get('SELECT 1 FROM session_types WHERE id=? AND wid=?', t.id, wid)) run('UPDATE session_types SET name=?,color=?,slots=?,place=? WHERE id=?', ...vals, t.id)
        else run('INSERT INTO session_types(name,color,slots,place,id,wid) VALUES(?,?,?,?,?,?)', ...vals, newId(), wid)
      }
      if (v.attendance) run('UPDATE workspaces SET attendance=? WHERE id=?', JSON.stringify({ on: !!v.attendance.on, late: int(v.attendance.late, 'Minutes', 1, 120), least: int(v.attendance.least, 'Percentage', 1, 100) } satisfies Attendance), wid)
    })
    for (const s of all('SELECT DISTINCT session_id id FROM waitlist q JOIN sessions s ON s.id=q.session_id WHERE s.wid=? AND s.start>?', wid, Date.now())) fillSpots(wid, s.id)
    audit(c, 'Edited session types')
    return c.json({ ok: true })
  })
}
