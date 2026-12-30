// Rank proposals and sanctions.
import type { Hono } from 'hono'
import type { Discipline, SanctionType } from '../shared/discipline.ts'
import type { Person, Role } from '../shared/types.ts'
import { readRoles } from './access.ts'
import { all, get, newId, run } from './db.ts'
import { color, fail, int, list, oneOf, str } from './input.ts'
import { tell } from './live.ts'
import { miniExtra, miniText } from './mini.ts'
import { outsider, refresh } from './outside.ts'
import { bossOf } from './people.ts'
import { towards } from './promotion.ts'
import { audit, can, need, staff, type Ctx, type Env } from './workspace.ts'

const DAY = 86400_000
type Member = ReturnType<typeof staff>[number]
const brief = (r: any): Person => ({ id: r.id, username: r.username, displayName: r.display_name ?? r.displayName, avatar: r.avatar })
const user = (id: number | null) => { const u = id && get('SELECT * FROM users WHERE id=?', id); return u ? brief(u) : null }
const find = (c: Ctx, id: unknown) => staff(c.get('w').id).find((x) => x.id === Number(id)) ?? fail('That person is not in the team.', 404)
const below = (c: Ctx, p: Member) => p.id !== c.get('me').id && (c.get('me').isOwner || p.rank < c.get('me').rank)

export const canSanction = (c: Ctx, p: Member) => can(c, 'staff.sanction') && below(c, p)
/** Whoever has the permission, and the line manager of the person. */
export const canPropose = (c: Ctx, p: Member) => below(c, p) && (can(c, 'staff.propose') || bossOf(c.get('w').id, p.id) === c.get('me').id)
const ACTIVE = 'revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)'
export const pointsOf = (wid: string, id: number) => get(`SELECT COALESCE(SUM(points),0) n FROM sanctions WHERE wid=? AND user_id=? AND ${ACTIVE}`, wid, id, Date.now())!.n as number

export function disciplineRoutes(ws: Hono<Env>, tools: { canRank: (c: Ctx, id: number, rank: number) => boolean; setRank: (c: Ctx, p: Member, to: Role) => Promise<void> }) {
  // ---------- Sanctions ----------
  const shape = (r: any) => ({ id: r.id, name: r.name, color: r.color, points: r.points, reason: r.reason, at: r.at, expiresAt: r.expires_at, until: r.until, seenAt: r.seen_at, reply: r.reply, replyAt: r.reply_at, revokedAt: r.revoked_at, revokeNote: r.revoke_note, revoker: user(r.revoker_id), author: user(r.author_id), extra: JSON.parse(r.extra),
    active: !r.revoked_at && (!r.expires_at || r.expires_at > Date.now()) })
  ws.get('/staff/:id/sanctions', (c) => {
    const w = c.get('w'), p = find(c, c.req.param('id')), mine = p.id === c.get('me').id
    if (!(mine && w.discipline.show) && !can(c, 'staff.sanction') && !can(c, 'staff.notes')) fail("Your rank doesn't have permission for this.", 403)
    const items = all('SELECT * FROM sanctions WHERE wid=? AND user_id=? ORDER BY at DESC LIMIT 200', w.id, p.id).map(shape)
    if (mine && !c.get('me').viewing) run('UPDATE sanctions SET seen_at=? WHERE wid=? AND user_id=? AND seen_at IS NULL', Date.now(), w.id, p.id)
    return c.json({ points: pointsOf(w.id, p.id), limit: w.discipline.limit, canGive: canSanction(c, p), items })
  })
  ws.get('/sanctions', (c) => {
    need(c, 'staff.sanction')
    const w = c.get('w'), team = new Map(staff(w.id).map((p) => [p.id, p])), out = new Map<number, any[]>()
    for (const r of all(`SELECT * FROM sanctions WHERE wid=? AND ${ACTIVE} ORDER BY at DESC`, w.id, Date.now())) if (team.has(r.user_id)) out.set(r.user_id, [...(out.get(r.user_id) ?? []), shape(r)])
    return c.json({ limit: w.discipline.limit, people: [...out].map(([id, items]) => ({ person: brief(team.get(id)), role: team.get(id)!.role, points: items.reduce((a, x) => a + x.points, 0), items })).sort((a, b) => b.points - a.points) })
  })
  ws.post('/staff/:id/sanctions', async (c) => {
    const w = c.get('w'), me = c.get('me'), p = find(c, c.req.param('id'))
    if (!can(c, 'staff.sanction')) need(c, 'staff.sanction')
    if (!below(c, p)) fail('You can only sanction people below you.', 403)
    const v = await c.req.json(), type = w.discipline.types.find((x) => x.id === v.type) ?? fail('Choose a type of sanction.'), now = Date.now()
    const reason = miniText(w.id, 'sanction', 'reason', v.reason, 'Reason', 2000), extra = miniExtra(w.id, 'sanction', v.extra), before = pointsOf(w.id, p.id)
    run('INSERT INTO sanctions(id,wid,user_id,author_id,type,name,color,points,reason,at,expires_at,until,extra) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', newId(), w.id, p.id, me.id, type.id, type.name, type.color, type.points, reason, now, type.days ? now + type.days * DAY : null, type.suspends ? now + type.suspends * DAY : null, extra)
    const total = before + type.points
    if (w.discipline.show) tell(w.id, [p.id], 'sanction', { name: type.name }, `person:${p.id}/sanctions`, me.id)
    if (w.discipline.limit && before < w.discipline.limit && total >= w.discipline.limit) tell(w.id, staff(w.id).filter((x) => x.id !== p.id && x.can('staff.sanction') && x.rank > p.rank).map((x) => x.id), 'sanction-limit', { who: p.displayName, n: String(total) }, `person:${p.id}/sanctions`)
    audit(c, 'Gave a sanction', `${p.username}: ${type.name}`)
    return c.json({ points: total, limit: w.discipline.limit })
  })
  const one = (c: Ctx) => get('SELECT * FROM sanctions WHERE id=? AND wid=?', c.req.param('sid')!, c.get('w').id) ?? fail('That sanction no longer exists.', 404)
  ws.post('/sanctions/:sid/revoke', async (c) => {
    const r = one(c), p = find(c, r.user_id)
    need(c, 'staff.sanction')
    if (!below(c, p)) fail('You can only sanction people below you.', 403)
    if (r.revoked_at) fail('It had already been taken back.', 409)
    run('UPDATE sanctions SET revoked_at=?, revoker_id=?, revoke_note=? WHERE id=?', Date.now(), c.get('me').id, str((await c.req.json()).note ?? '', 'Text', 500, 0), r.id)
    if (c.get('w').discipline.show) tell(c.get('w').id, [p.id], 'sanction-off', { name: r.name }, `person:${p.id}/sanctions`, c.get('me').id)
    audit(c, 'Took back a sanction', `${p.username}: ${r.name}`)
    return c.json({ ok: true })
  })
  ws.post('/sanctions/:sid/reply', async (c) => {
    const r = one(c), w = c.get('w'), me = c.get('me')
    if (r.user_id !== me.id || !w.discipline.show) fail('Only the person can answer.', 403)
    if (r.reply_at) fail('You have already answered.', 409)
    run('UPDATE sanctions SET reply=?, reply_at=? WHERE id=?', str((await c.req.json()).text, 'Text', 2000), Date.now(), r.id)
    tell(w.id, staff(w.id).filter((x) => x.id === r.author_id && x.can('staff.sanction')).map((x) => x.id), 'sanction-reply', { who: me.displayName }, `person:${me.id}/sanctions`, me.id)
    return c.json({ ok: true })
  })
  ws.put('/discipline', async (c) => {
    need(c, 'permissions')
    const v = await c.req.json(), seen = new Set<string>()
    const types = list(v.types, 'Types', 20).map((x: any): SanctionType => { const id = str(x.id, 'Type', 40); if (seen.has(id)) fail('Two types share the same id.'); seen.add(id); return { id, name: str(x.name, 'Name', 40), color: color(x.color), points: int(x.points, 'Points', 0, 100), days: int(x.days, 'Days', 0, 3650), suspends: int(x.suspends, 'Days', 0, 365) } })
    if (!types.length) fail('Leave at least one type.')
    const next: Discipline = { types, limit: int(v.limit, 'Points', 0, 1000), show: !!v.show }
    run('UPDATE workspaces SET discipline=? WHERE id=?', JSON.stringify(next), c.get('w').id)
    audit(c, 'Edited the sanctions')
    return c.json({ ok: true })
  })

  // ---------- Rank proposals ----------
  const decides = (c: Ctx, r: any, p: Member | undefined) => { const to = p && readRoles(c.get('w').id).find((x) => x.id === r.to_id); return !!to && r.status === 'pending' && tools.canRank(c, p!.id, p!.rank) && to.rank <= c.get('me').maxRank && (r.author_id !== c.get('me').id || c.get('me').isOwner) }
  const deals = (c: Ctx) => can(c, 'staff.rank') || can(c, 'staff.propose')
  const show = (c: Ctx, rows: any[]) => { const wid = c.get('w').id, team = new Map(staff(wid).map((p) => [p.id, p])), who = (id: number) => team.get(id) ?? outsider(wid, id); return rows.filter((r) => who(r.user_id)).map((r) => ({ id: r.id, person: { ...brief(who(r.user_id)), inTeam: team.has(r.user_id) }, from: r.from_name, to: r.to_name, up: !!r.up, reason: r.reason, note: r.note, status: r.status, at: r.at, decidedAt: r.decided_at, author: user(r.author_id), reviewer: user(r.reviewer_id), extra: JSON.parse(r.extra), checks: r.status === 'pending' ? r.up ? towards(c.get('w'), who(r.user_id)!, r.to_id)?.checks ?? [] : [] : r.checks ? JSON.parse(r.checks) : [], canDecide: decides(c, r, who(r.user_id)), mine: r.author_id === c.get('me').id })) }
  ws.get('/proposals', (c) => c.json(show(c, all(`SELECT * FROM proposals WHERE wid=? AND (author_id=? OR ?) AND user_id<>? ORDER BY status='pending' DESC, at DESC LIMIT 60`, c.get('w').id, c.get('me').id, +deals(c), c.get('me').isOwner ? -1 : c.get('me').id))))
  ws.get('/staff/:id/proposals', (c) => c.json(show(c, all('SELECT * FROM proposals WHERE wid=? AND user_id=? AND (author_id=? OR ?) AND user_id<>? ORDER BY at DESC LIMIT 30', c.get('w').id, Number(c.req.param('id')), c.get('me').id, +deals(c), c.get('me').isOwner ? -1 : c.get('me').id))))
  ws.post('/staff/:id/proposals', async (c) => {
    const w = c.get('w'), me = c.get('me'), id = Number(c.req.param('id')), mate = staff(w.id).find((x) => x.id === id)
    const p = mate ?? (outsider(w.id, id) ? await refresh(w.id, w.groupId, id) : fail('That person is not in the team.', 404))
    if (!p.roleId) fail('That person is not in the group. They have to join it before they can get a rank.', 409)
    if (!canPropose(c, p)) fail('You can only propose ranks for people below you.', 403)
    const v = await c.req.json(), to = readRoles(w.id).find((r) => r.id === String(v.roleId)) ?? fail('That rank does not exist.', 404)
    if (to.rank >= (me.isOwner ? 255 : me.rank)) fail('You can not propose a rank that high.', 403)
    if (to.id === p.roleId) fail('They already have that rank.')
    if (get("SELECT 1 FROM proposals WHERE wid=? AND user_id=? AND status='pending'", w.id, p.id)) fail('There is already a proposal waiting for that person.', 409)
    const goal = to.rank > p.rank ? towards(w, p, to.id) : null
    if (goal?.strict && !goal.ready && !me.isOwner) fail(`${p.displayName} does not meet the requirements for that rank yet.`, 409)
    run('INSERT INTO proposals(id,wid,user_id,author_id,from_id,from_name,to_id,to_name,up,reason,at,extra) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', newId(), w.id, p.id, me.id, p.roleId, p.role, to.id, to.name, +(to.rank > p.rank), miniText(w.id, 'promotion', 'reason', v.reason, 'Reason', 2000), Date.now(), miniExtra(w.id, 'promotion', v.extra))
    tell(w.id, staff(w.id).filter((x) => x.id !== p.id && x.can('staff.rank') && x.rank > Math.max(p.rank, to.rank)).map((x) => x.id), 'proposal', { who: me.displayName, name: p.displayName, rank: to.name }, mate ? `person:${p.id}/history` : 'proposals:', me.id)
    audit(c, 'Proposed a rank', `${p.username}: ${p.role} → ${to.name}`)
    return c.json({ ok: true })
  })
  const busy = new Set<string>()
  ws.post('/proposals/:pid', async (c) => {
    const w = c.get('w'), me = c.get('me'), v = await c.req.json(), status = oneOf(v.status, ['approved', 'denied'], 'Status'), note = str(v.note ?? '', 'Text', 500, 0)
    const r = get('SELECT * FROM proposals WHERE id=? AND wid=?', c.req.param('pid'), w.id) ?? fail('That proposal no longer exists.', 404)
    if (r.status !== 'pending' || busy.has(r.id)) fail('Someone has already decided on it.', 409)
    const mate = staff(w.id).find((x) => x.id === r.user_id)
    const p = mate ?? (outsider(w.id, r.user_id) ? await refresh(w.id, w.groupId, r.user_id) : fail('That person is not in the team.', 404))
    if (status === 'approved' && !p.roleId) fail('That person is not in the group. They have to join it before they can get a rank.', 409)
    if (!decides(c, r, p)) fail(r.author_id === me.id ? 'Someone else has to decide on your own proposal.' : 'You can only change the rank of people below you.', 403)
    // What they met is kept as it was on the day it was decided.
    const checks = r.up ? towards(w, p, r.to_id)?.checks ?? [] : []
    if (status === 'approved') {
      if (p.roleId !== r.from_id) fail('Their rank has changed since then. Make a new proposal.', 409)
      busy.add(r.id)
      try { await tools.setRank(c, p, readRoles(w.id).find((x) => x.id === r.to_id)!) } finally { busy.delete(r.id) }
    }
    run('UPDATE proposals SET status=?, reviewer_id=?, note=?, decided_at=?, checks=? WHERE id=?', status, me.id, note, Date.now(), JSON.stringify(checks), r.id)
    tell(w.id, [r.author_id], status === 'approved' ? 'proposal-yes' : 'proposal-no', { name: p.displayName, rank: r.to_name }, staff(w.id).some((x) => x.id === p.id) ? `person:${p.id}/history` : 'proposals:', me.id)
    audit(c, status === 'approved' ? 'Approved a rank proposal' : 'Denied a rank proposal', `${p.username}: ${r.to_name}`)
    return c.json({ ok: true })
  })
  ws.delete('/proposals/:pid', (c) => { run("DELETE FROM proposals WHERE id=? AND wid=? AND author_id=? AND status='pending'", c.req.param('pid'), c.get('w').id, c.get('me').id); return c.json({ ok: true }) })
}
