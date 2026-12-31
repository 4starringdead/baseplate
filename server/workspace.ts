// Loads a workspace with the caller's permissions, and keeps members in step with the Roblox group.
import type { Context, MiddlewareHandler } from 'hono'
import { DEFAULT_NAV_STYLE, DEFAULT_THEME, type Audience, type Nav, type NavItem, type Perm, type Person, type Role, type Theme, type Workspace } from '../shared/types.ts'
import { defaultDiscipline } from '../shared/discipline.ts'
import { DEFAULT_PROFILE } from '../shared/profile.ts'
import { isCurrent, fits, namedPeople, readBook, readRoles, resolve, type Access } from './access.ts'
import { all, DEMO, get, run, tx, unseal } from './db.ts'
import { currentUser, savePerson } from './auth.ts'
import { fail } from './input.ts'
import { refreshAll } from './outside.ts'
import { groupMenu } from '../shared/menu.ts'
import { trackRanks } from './promotion.ts'
import * as roblox from './roblox.ts'

export type Me = Person & Omit<Access, 'sources' | 'teams'> & { roles: string[]; viewing?: string }
export type Env = { Variables: { w: Workspace; me: Me } }
export type Ctx = Context<Env>

/** Menu items always match the visible sections: new ones go last and missing ones disappear. */
export function readNav(row: any): Nav {
  const saved = JSON.parse(row.nav), shown = all<{ id: string; template: string }>('SELECT id, template FROM pages WHERE wid=? AND hidden=0 ORDER BY position', row.id), pages = shown.map((p) => p.id), style = { ...DEFAULT_NAV_STYLE, ...saved.style }
  if (!saved.items && style.position !== 'top') return { items: groupMenu(shown, row.language), style }
  const items = ((saved.items ?? []) as NavItem[]).filter((i) => i.kind !== 'page' || pages.includes(i.pageId!))
  for (const id of pages) if (!items.some((i) => i.pageId === id)) items.push({ id: 'p-' + id, kind: 'page', pageId: id })
  return { items, style }
}
export const readFonts = (wid: string) => all("SELECT id, name, url FROM media WHERE wid=? AND kind='font' ORDER BY name", wid) as Workspace['fonts']

export function readWorkspace(row: any): Workspace {
  return { discipline: row.discipline ? JSON.parse(row.discipline) : defaultDiscipline(row.language === 'es'), promotion: JSON.parse(row.promotion), dialogs: JSON.parse(row.dialogs), profile: row.profile ? JSON.parse(row.profile) : DEFAULT_PROFILE, nav: readNav(row), fonts: readFonts(row.id), words: JSON.parse(row.words), signIn: { on: false, title: '', text: '', image: '', ...JSON.parse(row.sign_in) }, id: row.id, name: row.name, groupId: row.group_id, language: row.language, timezone: row.timezone, theme: { ...DEFAULT_THEME, ...JSON.parse(row.theme) } as Theme, setupStep: row.setup_step, ownerId: row.owner_id }
}
export function membership(w: Workspace, user: Person, book = readBook(w.id)): Me {
  const row = get('SELECT roles FROM members WHERE wid=? AND user_id=?', w.id, user.id)
  const { sources, teams, ...access } = resolve(book, user.id, row ? JSON.parse(row.roles) : [])
  if (access.suspended) access.perms = new Set()
  return { id: user.id, username: user.username, displayName: user.displayName, avatar: user.avatar, ...access, roles: access.roleIds }
}

/** What someone else would see. Only for full control, and only to look. */
function pretend(c: Ctx, w: Workspace, me: Me, as: string): Me {
  if (!me.perms.has('admin')) return fail('Only full control can see the dashboard as someone else.', 403)
  if (c.req.method !== 'GET') return fail('You are seeing the dashboard as someone else. Go back to yourself to change things.', 403)
  const book = readBook(w.id), [kind, id] = [as.slice(0, 2), as.slice(2)]
  if (kind === 'u:') {
    const u = get('SELECT * FROM users WHERE id=?', Number(id)) ?? fail('That person is not in the team.', 404)
    return { ...membership(w, { id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar }, book), viewing: u.display_name }
  }
  const nobody = -1, team = kind === 'g:' ? book.teams.find((t) => t.id === id) ?? fail('That department does not exist.', 404) : null
  const role = team ? book.roles.at(-1) : book.roles.find((r) => r.id === as) ?? fail('That rank does not exist.', 404)
  if (team) team.people.push({ id: nobody })
  const { sources, teams, ...access } = resolve(book, nobody, role ? [role.id] : [])
  return { ...me, ...access, id: me.id, roles: access.roleIds, viewing: team?.name ?? role!.name }
}

export const withWorkspace: MiddlewareHandler<Env> = async (c, next) => {
  const user = currentUser(c)
  if (!user) return fail('Sign in first.', 401)
  const row = get('SELECT * FROM workspaces WHERE id=?', c.req.param('wid') ?? '')
  if (!row) return fail('That company does not exist here.', 404)
  const w = readWorkspace(row)
  const as = c.req.header('x-view-as')
  let me = membership(w, user)
  if (me.suspended) {
    const why = w.discipline.show ? get('SELECT reason FROM sanctions WHERE wid=? AND user_id=? AND until=? AND revoked_at IS NULL', w.id, user.id, me.suspended)?.reason ?? '' : ''
    fail(`You are suspended until ${new Intl.DateTimeFormat(w.language, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: w.timezone }).format(me.suspended)}. ${why}`.trim(), 403)
  }
  if (!me.perms.has('access')) fail("Your rank doesn't have access to this company.", 403)
  if (as) me = pretend(c, w, me, as)
  if (!me.perms.has('access')) fail("Your rank doesn't have access to this company.", 403)
  c.set('w', w)
  c.set('me', me)
  await next()
}

export const can = (c: Ctx, p: Perm) => c.get('me').perms.has(p)
export const need = (c: Ctx, p: Perm) => { if (!can(c, p)) fail("Your rank doesn't have permission for this.", 403) }
/** An empty list means everyone. */
export const allowed = (c: Ctx, audience: Audience) => can(c, 'admin') || fits(c.get('me').tokens, audience)
/** Like allowed, but an empty audience is nobody. */
export const chosen = (c: Ctx, audience: Audience) => audience.length > 0 && allowed(c, audience)
export const audit = (c: Ctx, action: string, detail = '') =>
  run('INSERT INTO audit(wid,user_id,action,detail,at) VALUES(?,?,?,?,?)', c.get('w').id, c.get('me').id, action, detail.slice(0, 300), Date.now())

export function secrets(wid: string): { robloxKey?: string; webhook?: string } {
  const s = JSON.parse(get('SELECT secrets FROM workspaces WHERE id=?', wid)!.secrets)
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, unseal(v as string)]))
}

/** People who can enter this workspace, i.e. the staff. */
export function staff(wid: string) {
  const book = readBook(wid)
  return all('SELECT u.*, m.roles FROM users u JOIN members m ON m.user_id=u.id AND m.wid=?', wid).flatMap((u) => {
    const a = resolve(book, u.id, JSON.parse(u.roles))
    if (!a.perms.has('access')) return []
    return [{ id: u.id as number, username: u.username as string, displayName: u.display_name as string, avatar: u.avatar as string, suspended: a.suspended, tokens: a.tokens, can: (p: Perm) => !a.suspended && a.perms.has(p), roleIds: a.roleIds, roleId: a.roleId, role: a.roleName, rank: a.isOwner ? Math.max(a.rank, 256) : a.rank,
      teams: a.teams.map((t) => ({ name: t.name, color: t.color, head: t.people.some((p) => p.id === u.id && p.head && isCurrent(p.until)) })) }]
  }).sort((a, b) => b.rank - a.rank || a.username.localeCompare(b.username))
}

export function saveRoles(wid: string, fresh: Omit<Role, 'perms' | 'limits'>[]) {
  const keep = new Set(fresh.map((r) => r.id))
  for (const r of readRoles(wid)) if (!keep.has(r.id)) run('DELETE FROM roles WHERE wid=? AND id=?', wid, r.id)
  for (const r of fresh) run('INSERT INTO roles(wid,id,name,rank,member_count) VALUES(?,?,?,?,?) ON CONFLICT DO UPDATE SET name=excluded.name,rank=excluded.rank,member_count=excluded.member_count', wid, r.id, r.name, r.rank, r.memberCount)
}

const running = new Set<string>()
/** Reads everything from Roblox first and writes in one go, so a failure halfway never locks anyone out. Returns how many ranks it couldn't read. */
export async function sync(wid: string): Promise<number> {
  if (DEMO) { run('UPDATE workspaces SET synced_at=? WHERE id=?', Date.now(), wid); return 0 }
  if (running.has(wid)) return 0
  running.add(wid)
  try {
    const groupId = get('SELECT group_id FROM workspaces WHERE id=?', wid)!.group_id
    const roles = await roblox.groupRoles(groupId)
    const book = readBook(wid), open = new Set([...book.roles.filter((r) => r.perms.length).map((r) => r.id), ...book.teams.flatMap((t) => t.roles)])
    const people = new Map<number, Person & { roles: string[] }>(), unread = new Set<string>()
    const key = secrets(wid).robloxKey ?? process.env.ROBLOX_API_KEY
    const list = (role: string) => roblox.roleMembers(groupId, role).catch((e) => { if (!key || e.status === 502) throw e; return roblox.roleMembersWithKey(groupId, role, key) })
    for (const r of roles.filter((r) => open.has(r.id))) {
      // Roblox can refuse to list one rank. The rest still load, and whoever had that rank keeps what they had.
      const held = await list(r.id).catch((e) => { if (e.status === 502 || !e.status) throw e; unread.add(r.id); return [] })
      for (const p of held) {
        const seen = people.get(p.id)
        if (seen) seen.roles.push(r.id); else people.set(p.id, { ...p, roles: [r.id] })
      }
    }
    for (const id of namedPeople(book)) if (!people.has(id)) {
      const held = await roblox.userRoles(id, groupId), u = get('SELECT * FROM users WHERE id=?', id)
      if (held.length && u) people.set(id, { id, username: u.username, displayName: u.display_name, avatar: '', roles: held })
    }
    const pics = await roblox.avatars([...people.keys()])
    const owner = get('SELECT owner_id FROM workspaces WHERE id=?', wid)!.owner_id
    tx(() => {
      saveRoles(wid, roles)
      for (const m of all('SELECT user_id, roles FROM members WHERE wid=?', wid)) {
        const kept = (JSON.parse(m.roles) as string[]).filter((r) => unread.has(r)), p = people.get(m.user_id)
        if (p) p.roles.push(...kept); else if (!kept.length && m.user_id !== owner) run('DELETE FROM members WHERE wid=? AND user_id=?', wid, m.user_id)
      }
      for (const p of people.values()) {
        savePerson({ ...p, avatar: pics.get(p.id) ?? '' })
        run('INSERT INTO members VALUES(?,?,?) ON CONFLICT DO UPDATE SET roles=excluded.roles', wid, p.id, JSON.stringify(p.roles))
      }
      if (!unread.size) run('UPDATE workspaces SET synced_at=? WHERE id=?', Date.now(), wid)
    })
    trackRanks(wid, staff(wid))
    if (!DEMO) await refreshAll(wid, groupId)
    return unread.size
  } finally { running.delete(wid) }
}
export const syncSoon = (wid: string) => void sync(wid).catch((e) => console.error(`Sync failed for ${wid}: ${e.message}`))

/** Sends a short message to the company's Discord channel. Never blocks or breaks the request. */
export function notify(w: Workspace, title: string, description: string) {
  const hook = secrets(w.id).webhook
  if (!hook || DEMO) return
  fetch(hook, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ allowed_mentions: { parse: [] }, embeds: [{ title: title.slice(0, 250), description: description.slice(0, 1500), color: parseInt(w.theme.accent.slice(1), 16) }] }),
  }).then((r) => { if (!r.ok) console.error(`Discord webhook answered ${r.status}`) }, (e) => console.error(`Discord webhook failed: ${e.message}`))
}
