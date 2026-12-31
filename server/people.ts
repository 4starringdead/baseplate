// The page of each person: their details, activity, history and time off.
import { leads } from './departments.ts'
import type { Hono } from 'hono'
import { asField, BUILT_IN, isBuiltIn, isFixed, type ProfileField } from '../shared/profile.ts'
import type { Person, Workspace } from '../shared/types.ts'
import { all, DEMO, get, run } from './db.ts'
import { color, date, fail, fields, ids, int, list, oneOf, record, safeUrl, str } from './input.ts'
import { changed } from './live.ts'
import * as roblox from './roblox.ts'
import type { Stays } from '../shared/stays.ts'
import { afkOf, GAP } from './tracker.ts'
import { localDay, period, validTimezone } from './time.ts'
import { allowed, audit, can, need, secrets, staff, type Ctx, type Env } from './workspace.ts'

type Member = ReturnType<typeof staff>[number]
type Info = { about: string; cover: string; coverImage: string; data: Record<string, any> }
const EMPTY: Info = { about: '', cover: '', coverImage: '', data: {} }

const readInfo = (wid: string, id: number): Info => { const r = get('SELECT info FROM person_info WHERE wid=? AND user_id=?', wid, id); return r ? { ...EMPTY, ...JSON.parse(r.info) } : EMPTY }
const saveInfo = (wid: string, id: number, info: Info) => run('INSERT INTO person_info VALUES(?,?,?) ON CONFLICT DO UPDATE SET info=excluded.info', wid, id, JSON.stringify(info))
const brief = ({ id, username, displayName, avatar }: Person) => ({ id, username, displayName, avatar })

const find = (c: Ctx, team = staff(c.get('w').id)) => {
  const id = Number(c.req.param('id'))
  if (id !== c.get('me').id) need(c, 'staff.view')
  return team.find((x) => x.id === id) ?? fail('That person is not in the team.', 404)
}
/** Who edits the details of others can do it with people below them. The owner can with everyone. */
/** Who someone reports to, or 0. */
export const bossOf = (wid: string, id: number): number => readInfo(wid, id).data.manager ?? 0
const manages = (c: Ctx, p: Member) => can(c, 'staff.info') && (c.get('me').isOwner || p.rank < c.get('me').rank)
const self = (c: Ctx, p: Member) => p.id === c.get('me').id

/** Asks Roblox once when someone joined the group. It needs the API key, so without one the date is written by hand. */
const asked = new Set<string>()
async function askJoined(w: Workspace, id: number) {
  const key = DEMO ? '' : secrets(w.id).robloxKey ?? process.env.ROBLOX_API_KEY, mark = `${w.id}:${id}`
  if (!key || asked.has(mark)) return
  asked.add(mark)
  const at = await roblox.joinedAt(w.groupId, id, key).catch(() => '')
  const info = readInfo(w.id, id)
  if (!at || info.data.joined) return
  saveInfo(w.id, id, { ...info, data: { ...info.data, joined: localDay(w.timezone, Date.parse(at)).iso } })
  changed(w.id, 'staff')
}

export type QuotaRow = { id: string; name: string; metric: string; target: number; endsAt: number; people: { person: { id: number }; value: number | null }[] }
export function peopleRoutes(ws: Hono<Env>, tools: {
  minutes: (wid: string, from: number, to: number) => Map<number, number>
  quotas: (w: Workspace, people: Member[], c?: Ctx) => QuotaRow[]
  canRank: (c: Ctx, id: number, rank: number) => boolean
  more: (c: Ctx, p: Member) => object
}) {
  ws.get('/staff/:id', (c) => {
    const w = c.get('w'), team = staff(w.id), p = find(c, team), info = readInfo(w.id, p.id), mine = self(c, p), over = manages(c, p)
    const sees = mine || can(c, 'activity.all') || leads(c, p), [from, to] = period(w.timezone, 'week'), today = localDay(w.timezone).iso
    if (!info.data.joined) void askJoined(w, p.id)
    const bosses = new Map(all('SELECT user_id, info FROM person_info WHERE wid=?', w.id).map((r) => [r.user_id as number, JSON.parse(r.info).data?.manager as number | undefined]))
    // The chain of command follows the same privacy as its field.
    const line = w.profile.find((f) => f.kind === 'manager'), chain = !!line && (mine || over || allowed(c, line.view)), boss = team.find((x) => x.id === info.data.manager)
    const { tokens, can: _, suspended, ...shown } = p
    return c.json({
      ...shown, about: info.about, cover: info.cover, coverImage: info.coverImage,
      away: !!get("SELECT 1 FROM notices WHERE wid=? AND user_id=? AND status='approved' AND start<=? AND end>=?", w.id, p.id, today, today),
      fields: w.profile.filter((f) => mine || over || allowed(c, f.view)).map((f) => ({ ...f, value: isFixed(f.kind) ? undefined : info.data[f.id], canEdit: !isFixed(f.kind) && (over || (mine && f.edit === 'self')) })),
      manager: chain && boss ? brief(boss) : null,
      reports: chain ? team.filter((x) => bosses.get(x.id) === p.id).map(brief) : [],
      minutes: sees ? tools.minutes(w.id, from, to).get(p.id) ?? 0 : null,
      lastSeen: sees ? get("SELECT MAX(end) at FROM activity WHERE wid=? AND user_id=? AND job<>'manual'", w.id, p.id)?.at ?? null : null,
      canEdit: mine || over, canRank: tools.canRank(c, p.id, p.rank), maxRank: c.get('me').maxRank, ...tools.more(c, p),
    })
  })

  ws.get('/staff/:id/activity', (c) => {
    const w = c.get('w'), p = find(c), now = Date.now()
    if (!self(c, p) && !leads(c, p)) need(c, 'activity.all')
    const weeks = Array.from({ length: 12 }, (_, i) => {
      const [from, to] = period(w.timezone, 'week', now, i - 11)
      return { from: localDay(w.timezone, from).iso, minutes: Math.floor((get('SELECT SUM(MIN(end,?)-MAX(start,?)) ms FROM activity WHERE wid=? AND user_id=? AND end>? AND start<?', to, from, w.id, p.id, from, to)?.ms ?? 0) / 60000) }
    })
    const sessions = can(c, 'sessions.view') ? all(`SELECT s.id, s.title, s.start, s.type_id, s.host_id, (SELECT slot FROM claims WHERE session_id=s.id AND user_id=?1) slot, (SELECT state FROM claims WHERE session_id=s.id AND user_id=?1) state FROM sessions s
      WHERE wid=?2 AND (host_id=?1 OR EXISTS(SELECT 1 FROM claims WHERE session_id=s.id AND user_id=?1)) ORDER BY start DESC LIMIT 15`, p.id, w.id) : []
    return c.json({
      weeks,
      sessions: sessions.map((s) => ({ id: s.id, title: s.title, typeId: s.type_id, start: s.start, hosts: s.host_id === p.id, slot: s.slot ?? '', state: s.state ?? '' })),
      quotas: tools.quotas(w, [p], c),
    })
  })

  /** Every time they were in the game: when they came in, when they left and how much of it counts. Fifty at a time. */
  ws.get('/staff/:id/stays', (c) => {
    const w = c.get('w'), p = find(c), now = Date.now(), span = oneOf(c.req.query('span') ?? 'week', ['week', 'month', 'all'] as const, 'Period'), from = span === 'all' ? 0 : period(w.timezone, span)[0], [at, last] = (c.req.query('before') ?? '').split('_')
    if (!self(c, p) && !leads(c, p)) need(c, 'activity.all')
    const mins = (ms: number) => Math.floor((ms ?? 0) / 60000), total = get('SELECT SUM(end-MAX(start,?3)) ms, COUNT(*) n FROM stays WHERE wid=?1 AND user_id=?2 AND end>?3', w.id, p.id, from)!
    const rows = all(`SELECT * FROM (
      SELECT s.id, s.start, s.end, s.gone, 0 hand, '' note, '[]' extra, COALESCE(g.name,'') game, NULL author, (SELECT SUM(MIN(a.end,s.end)-MAX(a.start,s.start)) FROM activity a WHERE a.wid=s.wid AND a.user_id=s.user_id AND a.job=s.job AND a.start<s.end AND a.end>s.start) ms FROM stays s LEFT JOIN games g ON g.wid=s.wid AND g.place=s.place WHERE s.wid=?1 AND s.user_id=?2 AND s.end>?3
      UNION ALL SELECT a.id, a.start, a.end, 1, 1, a.note, a.extra, '', u.display_name, a.end-a.start FROM activity a LEFT JOIN users u ON u.id=a.author_id WHERE a.wid=?1 AND a.user_id=?2 AND a.end>?3 AND a.job='manual'
    ) WHERE ?4=0 OR start<?4 OR (start=?4 AND id<?5) ORDER BY start DESC, id DESC LIMIT 51`, w.id, p.id, from, Number(at) || 0, last ?? ''), page = rows.slice(0, 50), end = page.at(-1)
    return c.json({
      inGame: mins(total.ms), times: total.n, afk: afkOf(w.id), next: rows.length > 50 ? `${end.start}_${end.id}` : '',
      counts: mins(get('SELECT SUM(end-MAX(start,?3)) ms FROM activity WHERE wid=?1 AND user_id=?2 AND end>?3', w.id, p.id, from)!.ms),
      quotas: tools.quotas(w, [p], c).filter((q) => q.metric === 'minutes').map((q) => ({ id: q.id, name: q.name, target: q.target, endsAt: q.endsAt, value: q.people[0].value ?? 0 })),
      list: page.map((r) => ({ id: r.id, start: r.start, end: r.end, live: !r.gone && r.end > now - GAP, counts: mins(r.ms), game: r.game, byHand: !!r.hand, note: r.note, author: r.author, extra: JSON.parse(r.extra) })),
    } satisfies Stays)
  })

  /** Without permission to read notes, only the rank changes are shown. */
  ws.get('/staff/:id/log', (c) => {
    const w = c.get('w'), p = find(c)
    return c.json(all(`SELECT l.*, u.username, u.display_name, u.avatar FROM staff_log l JOIN users u ON u.id=l.author_id WHERE wid=? AND l.user_id=? ${can(c, 'staff.notes') ? '' : "AND kind='rank'"} ORDER BY at DESC LIMIT 200`, w.id, p.id)
      .map((r) => ({ id: r.id, kind: r.kind, body: r.body, at: r.at, extra: JSON.parse(r.extra), author: { id: r.author_id, username: r.username, displayName: r.display_name, avatar: r.avatar } })))
  })

  /** Everyone in the team can see approved days. Reasons and the rest are for the person and whoever reviews. */
  ws.get('/staff/:id/notices', (c) => {
    const w = c.get('w'), p = find(c), full = self(c, p) || can(c, 'notices.manage') || leads(c, p)
    return c.json(all(`SELECT * FROM notices WHERE wid=? AND user_id=? ${full ? '' : "AND status='approved'"} ORDER BY start DESC LIMIT 60`, w.id, p.id)
      .map((r) => ({ id: r.id, start: r.start, end: r.end, status: r.status, reason: full ? r.reason : '', note: full ? r.note : '', extra: full ? JSON.parse(r.extra) : [] })))
  })

  ws.patch('/staff/:id/info', async (c) => {
    const w = c.get('w'), team = staff(w.id), p = find(c, team), mine = self(c, p), over = manages(c, p)
    if (!mine && !over) fail('You can only edit the details of people below you.', 403)
    const v = await c.req.json(), info = structuredClone(readInfo(w.id, p.id))
    if (v.about !== undefined) info.about = str(v.about, 'About', 300, 0)
    if (v.cover !== undefined) info.cover = v.cover ? color(v.cover) : ''
    if (v.coverImage !== undefined) info.coverImage = safeUrl(v.coverImage).startsWith('/uploads/') ? safeUrl(v.coverImage) : ''
    for (const [id, x] of Object.entries(v.data ?? {})) {
      const f = w.profile.find((y) => y.id === id) ?? fail('That detail no longer exists.')
      if (isFixed(f.kind) || (!over && f.edit !== 'self')) fail('You can not change that detail.', 403)
      if (x === '' || x === null || x === false) { delete info.data[id]; continue }
      info.data[id] = value(f, x, p, team, w)
    }
    saveInfo(w.id, p.id, info)
    if (!mine) audit(c, 'Edited the details of a person', p.username)
    return c.json({ ok: true })
  })

  ws.put('/profile-fields', async (c) => {
    need(c, 'lists')
    const next = list((await c.req.json()).fields, 'Fields', 40).map((f: any): ProfileField => {
      if (isBuiltIn(f?.kind)) return { id: f.kind, kind: f.kind, name: str(f.name ?? '', 'Field name', 60, 0), edit: oneOf(f.edit, ['self', 'staff'], 'Who fills it in'), view: ids(f.view) }
      const [d] = fields([{ ...f, type: f?.kind }])
      if (d.id in BUILT_IN || d.id === '__proto__') fail('That detail no longer exists.')
      return { id: d.id, kind: d.type, name: d.name, ...(d.options ? { options: d.options } : {}), edit: oneOf(f.edit, ['self', 'staff'], 'Who fills it in'), view: ids(f.view) }
    })
    if (new Set(next.map((f) => f.id)).size !== next.length) fail('Two fields share the same id.')
    run('UPDATE workspaces SET profile=? WHERE id=?', JSON.stringify(next), c.get('w').id)
    audit(c, 'Edited the profile details')
    return c.json({ ok: true })
  })
}

function value(f: ProfileField, x: unknown, p: Member, team: Member[], w: Workspace) {
  if (f.kind === 'discord') { const s = str(x, 'Discord', 40).replace(/^@/, ''); return /^[\w.]{2,32}(#\d{4})?$/.test(s) ? s : fail('That is not a Discord username.') }
  // Only the day and the month: nobody's age is kept.
  if (f.kind === 'birthday') { const s = str(x, 'Birthday', 5); date(`2024-${s}`, 'Birthday'); return s }
  if (f.kind === 'timezone') { const s = str(x, 'Time zone', 60); return validTimezone(s) ? s : fail('That time zone does not exist.') }
  if (f.kind === 'joined') { const d = date(x, 'Date'); return d <= localDay(w.timezone).iso ? d : fail('The date is in the future.') }
  if (f.kind === 'manager') {
    const boss = int(x, 'Person', 1, Number.MAX_SAFE_INTEGER)
    if (!team.some((y) => y.id === boss)) fail('That person is not in the team.', 404)
    for (let at: number | undefined = boss, n = 0; at && n < 200; n++) { if (at === p.id) fail('They would end up reporting to themselves.'); at = readInfo(w.id, at).data.manager }
    return boss
  }
  return record([{ ...asField(f), required: true }], { [f.id]: x })[f.id]
}

