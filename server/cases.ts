// Cases: questions, complaints and reports, each with its own private conversation.
import { createHmac } from 'node:crypto'
import type { Hono } from 'hono'
import { defaultKinds, type Case, type CaseKind, type CasePost, type CaseStatus, type FullCase } from '../shared/cases.ts'
import type { Person } from '../shared/types.ts'
import { fits } from './access.ts'
import { limit } from './auth.ts'
import { all, get, newId, run, secretKey, tx } from './db.ts'
import { color, fail, ids, list, oneOf, str } from './input.ts'
import { tell } from './live.ts'
import { audit, can, need, staff, type Ctx, type Env } from './workspace.ts'

const DAY = 86400_000
type Member = ReturnType<typeof staff>[number]
type Row = { id: string; wid: string; number: number; kind: string; title: string; user_id: number | null; mask: string; about_id: number | null; player: string; assignee_id: number | null; status: CaseStatus; at: number; updated_at: number }
const brief = (p: Person): Person => ({ id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar })
const known = (id: number | null): Person | null => { const u = id ? get('SELECT * FROM users WHERE id=?', id) : null; return u ? { id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar } : null }
/** An anonymous case doesn't say who wrote it, not even in the database: only this, which can't be turned back into a name without the key of the server. */
const mask = (caseId: string, user: number) => createHmac('sha256', secretKey).update(`case:${caseId}:${user}`).digest('base64url')
const wrote = (r: Row, user: number) => (r.user_id ? r.user_id === user : r.mask === mask(r.id, user))

export const readKinds = (wid: string): CaseKind[] => { const w = get('SELECT cases, language FROM workspaces WHERE id=?', wid)!; return w.cases ? JSON.parse(w.cases) : defaultKinds(w.language === 'es') }

export function caseRoutes(ws: Hono<Env>) {
  /** Who attends to a case. Never the person it is about, and never whoever wrote it. */
  const readers = (team: Member[], kind: CaseKind | undefined, about: number | null, author = 0) => team.filter((p) => p.can('cases.manage') && p.id !== about && p.id !== author && (!kind || p.can('admin') || fits(p.tokens, kind.readers)))
  const attends = (r: Row, kinds: Map<string, CaseKind>, team: Member[], me: number) => !wrote(r, me) && readers(team, kinds.get(r.kind), r.about_id).some((p) => p.id === me)
  /** The author, to send them a notification. For an anonymous case, by trying everyone in the team. */
  const authorOf = (r: Row, team: Member[]) => r.user_id ?? team.find((p) => wrote(r, p.id))?.id ?? 0
  const setup = (c: Ctx) => { const wid = c.get('w').id; return { wid, me: c.get('me').id, kinds: new Map(readKinds(wid).map((k) => [k.id, k])), team: staff(wid) } }
  const show = (r: Row, me: number, attend: boolean): Case => ({ id: r.id, number: r.number, kind: r.kind, title: r.title, status: r.status, author: known(r.user_id), mine: wrote(r, me), about: known(r.about_id), player: r.player, assignee: known(r.assignee_id), at: r.at, updated: r.updated_at, canAttend: attend })
  /** Seeing the dashboard as someone else never opens their cases. */
  const self = (c: Ctx) => { if (c.get('me').viewing) fail('Cases are private. Go back to yourself to see yours.', 403) }
  const one = (c: Ctx) => {
    self(c)
    const s = setup(c), r = get('SELECT * FROM cases WHERE id=? AND wid=?', c.req.param('id') ?? '', s.wid) as Row | undefined, attend = !!r && attends(r, s.kinds, s.team, s.me)
    // The same answer whether it doesn't exist or it isn't for them.
    if (!r || !(attend || wrote(r, s.me))) return fail('That case does not exist.', 404)
    return { ...s, r, attend }
  }
  ws.get('/cases', (c) => {
    if (c.get('me').viewing) return c.json([])
    const { wid, me, kinds, team } = setup(c)
    return c.json((all("SELECT * FROM cases WHERE wid=? AND (status<>'closed' OR updated_at>?) ORDER BY status='closed', updated_at DESC LIMIT 1000", wid, Date.now() - 180 * DAY) as Row[]).flatMap((r) => { const attend = attends(r, kinds, team, me); return attend || wrote(r, me) ? [show(r, me, attend)] : [] }).slice(0, 300))
  })
  /** What the form needs. `who` says who will read it, so nobody has to guess. */
  ws.get('/cases/setup', (c) => { const { me, kinds, team } = setup(c); return c.json({ kinds: [...kinds.values()].map((k) => ({ ...k, readers: undefined, who: readers(team, k, null, me).map(brief) })), people: team.filter((p) => p.id !== me).map(brief) }) })
  ws.get('/cases/kinds', (c) => { need(c, 'permissions'); return c.json(readKinds(c.get('w').id)) })
  ws.put('/cases/kinds', async (c) => {
    need(c, 'permissions')
    const kinds = list((await c.req.json()).kinds, 'Types', 20).map((k: any): CaseKind => ({ id: k.id && /^[\w-]{1,24}$/.test(k.id) ? k.id : newId(), name: str(k.name, 'Name', 60), text: str(k.text ?? '', 'Text', 500, 0), color: color(k.color), about: oneOf(k.about ?? '', ['', 'staff', 'player'] as const, 'Option'), anonymous: !!k.anonymous, readers: ids(k.readers) }))
    if (!kinds.length) fail('Leave at least one type.')
    if (new Set(kinds.map((k) => k.id)).size !== kinds.length) fail('Two types are the same.')
    run('UPDATE workspaces SET cases=? WHERE id=?', JSON.stringify(kinds), c.get('w').id); audit(c, 'Edited the types of cases')
    return c.json({ ok: true })
  })
  const post = (r: Row, user: number, body: string, inside = false, event = '') => {
    const now = Date.now(), hidden = !r.user_id && wrote(r, user)
    run('INSERT INTO case_posts(id,case_id,user_id,body,inside,event,at) VALUES(?,?,?,?,?,?,?)', newId(), r.id, hidden ? null : user, body, +inside, event, now)
    run('UPDATE cases SET updated_at=? WHERE id=?', now, r.id)
  }
  /** To whoever wrote it. For an anonymous one the notification doesn't say which case it is, because notifications are stored with a name. */
  const answer = (r: Row, team: Member[], kind: 'case-reply' | 'case-closed') => tell(r.wid, [authorOf(r, team)].filter(Boolean), r.user_id ? kind : 'case-anon', r.user_id ? { title: r.title } : {}, r.user_id ? 'case:' + r.id : 'cases:')
  ws.post('/cases', async (c) => {
    self(c); limit(c, 'case', 12, 10 * 60_000)
    const { wid, me, kinds, team } = setup(c), v = await c.req.json(), kind = kinds.get(String(v.kind)) ?? fail('Choose what it is about.'), title = str(v.title, 'Title', 140), body = str(v.body, 'Text', 6000), id = newId(), now = Date.now(), hidden = !!v.anonymous
    if (hidden && !kind.anonymous) fail('This type can’t be sent without your name.')
    const about = kind.about === 'staff' && v.aboutId ? Number(v.aboutId) : null, player = kind.about === 'player' ? str(v.player, 'Player', 60) : ''
    if (about && (about === me || !team.some((p) => p.id === about))) fail('That person is not in the team.', 404)
    const who = readers(team, kind, about, me)
    if (!who.length) fail('Right now nobody else could attend to it. Talk to whoever runs the company.')
    if ((all("SELECT * FROM cases WHERE wid=? AND status<>'closed'", wid) as Row[]).filter((r) => wrote(r, me)).length >= 15) fail('You already have many open cases. Wait for an answer first.')
    tx(() => {
      const number = (get('SELECT MAX(number) n FROM cases WHERE wid=?', wid)!.n ?? 0) + 1
      run('INSERT INTO cases(id,wid,number,kind,title,user_id,mask,about_id,player,status,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id, wid, number, kind.id, title, hidden ? null : me, hidden ? mask(id, me) : '', about, player, 'open', now, now)
      post(get('SELECT * FROM cases WHERE id=?', id) as Row, me, body)
    })
    tell(wid, who.map((p) => p.id), 'case-new', { kind: kind.name, title }, 'case:' + id)
    return c.json({ id })
  })
  ws.get('/cases/:id', (c) => {
    const { r, me, attend, team, kinds } = one(c)
    const posts = all('SELECT p.*, u.username, u.display_name, u.avatar FROM case_posts p LEFT JOIN users u ON u.id=p.user_id WHERE case_id=? ORDER BY p.at, p.rowid', r.id).filter((p) => attend || !p.inside).map((p): CasePost => ({ id: p.id, person: p.user_id ? { id: p.user_id, username: p.username, displayName: p.display_name, avatar: p.avatar } : null, fromAuthor: !p.user_id || p.user_id === r.user_id, inside: !!p.inside, event: p.event, body: p.body, at: p.at }))
    return c.json({ ...show(r, me, attend), posts, readers: readers(team, kinds.get(r.kind), r.about_id, r.user_id ?? 0).filter((p) => attend || r.user_id || !wrote(r, p.id)).map(brief) } satisfies FullCase)
  })
  ws.post('/cases/:id', async (c) => {
    const { r, me, attend, team } = one(c), v = await c.req.json(), inside = !!v.inside && attend, body = str(v.body, 'Text', 6000)
    limit(c, 'case-post', 60, 10 * 60_000)
    post(r, me, body, inside)
    if (inside) return c.json({ ok: true })
    if (attend) {
      // The first to answer keeps it, so two people don't do the same work.
      run("UPDATE cases SET status='answered', assignee_id=COALESCE(assignee_id,?) WHERE id=?", me, r.id); answer(r, team, 'case-reply')
    } else {
      run("UPDATE cases SET status='open' WHERE id=?", r.id)
      const kinds = new Map(readKinds(r.wid).map((k) => [k.id, k])), to = readers(team, kinds.get(r.kind), r.about_id), mineNow = to.find((p) => p.id === r.assignee_id)
      tell(r.wid, (mineNow ? [mineNow] : to).map((p) => p.id), 'case-back', { title: r.title }, 'case:' + r.id, me)
    }
    return c.json({ ok: true })
  })
  ws.patch('/cases/:id', async (c) => {
    const { r, me, attend, team, kinds } = one(c), v = await c.req.json()
    if (v.status !== undefined) {
      const status = oneOf(v.status, ['open', 'closed'] as const, 'Status')
      if ((status === 'closed') !== (r.status === 'closed')) {
        run('UPDATE cases SET status=? WHERE id=?', status, r.id); post(r, me, '', false, status === 'closed' ? 'closed' : 'open')
        if (attend && status === 'closed') answer(r, team, 'case-closed')
      }
    }
    if (v.assigneeId !== undefined) {
      if (!attend) fail('Only whoever attends to cases can do that.', 403)
      const id = v.assigneeId ? Number(v.assigneeId) : null
      if (id && !readers(team, kinds.get(r.kind), r.about_id, r.user_id ?? 0).some((p) => p.id === id)) fail('That person can’t attend to this case.', 403)
      run('UPDATE cases SET assignee_id=? WHERE id=?', id, r.id)
      if (id && id !== r.assignee_id) { post(r, me, known(id)!.displayName, true, 'assigned'); tell(r.wid, [id], 'case-yours', { title: r.title }, 'case:' + r.id, me) }
    }
    return c.json({ ok: true })
  })
  ws.delete('/cases/:id', (c) => { const { r } = one(c); if (!can(c, 'admin')) fail('Only full control can delete a case.', 403); run('DELETE FROM cases WHERE id=?', r.id); audit(c, 'Deleted a case', `#${r.number}`); return c.json({ ok: true }) })
}
