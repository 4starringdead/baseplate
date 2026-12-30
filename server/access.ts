// Works out what each person can do. Permissions come from their ranks, their teams and their own exceptions.
import { PERM_KEYS, type Audience, type Limits, type Perm, type PersonRule, type Role, type Team } from '../shared/types.ts'
import { all, get } from './db.ts'

export const readRoles = (wid: string): Role[] =>
  all('SELECT * FROM roles WHERE wid=? ORDER BY rank DESC', wid).map((r) => ({ id: r.id, name: r.name, rank: r.rank, memberCount: r.member_count, perms: JSON.parse(r.perms), limits: JSON.parse(r.limits) }))
export const readTeams = (wid: string): Team[] =>
  all('SELECT * FROM teams WHERE wid=? ORDER BY name', wid).map((t) => ({ id: t.id, name: t.name, color: t.color, perms: JSON.parse(t.perms), limits: JSON.parse(t.limits), roles: JSON.parse(t.roles), people: JSON.parse(t.people) }))
export const readRules = (wid: string): PersonRule[] =>
  all('SELECT * FROM person_rules WHERE wid=?', wid).map((r) => ({ userId: r.user_id, allow: JSON.parse(r.allow), deny: JSON.parse(r.deny) }))

export type Book = { roles: Role[]; teams: Team[]; rules: PersonRule[]; ownerId: number; /** People who can't enter for now, and until when. */ suspended: Map<number, number> }
export const readBook = (wid: string): Book => ({ roles: readRoles(wid), teams: readTeams(wid), rules: readRules(wid), ownerId: get('SELECT owner_id FROM workspaces WHERE id=?', wid)?.owner_id, suspended: new Map(all('SELECT user_id, MAX(until) t FROM sanctions WHERE wid=? AND revoked_at IS NULL AND until>? GROUP BY user_id', wid, Date.now()).map((r) => [r.user_id as number, r.t as number])) })

export type Source = { kind: 'rank' | 'team' | 'person' | 'owner'; name: string }
export type Access = { perms: Set<Perm>; tokens: string[]; rank: number; maxRank: number; roleName: string; roleId: string; roleIds: string[]; teams: Team[]; isOwner: boolean; suspended: number; sources: Map<Perm, Source[]> }

export const isCurrent = (until?: string) => !until || until >= new Date().toISOString().slice(0, 10)

export function resolve(book: Book, userId: number, held: string[]): Access {
  const mine = book.roles.filter((r) => held.includes(r.id)), isOwner = book.ownerId === userId
  // Whoever leaves the group loses their teams and exceptions too.
  const inside = mine.length > 0 || isOwner
  const teams = inside ? book.teams.filter((t) => t.roles.some((r) => held.includes(r)) || t.people.some((p) => p.id === userId && isCurrent(p.until))) : []
  const rule = inside ? book.rules.find((r) => r.userId === userId) : undefined
  const sources = new Map<Perm, Source[]>(), rank = isOwner ? 256 : mine[0]?.rank ?? 0
  let ceiling = 0
  const take = (perms: Perm[], source: Source, limits: Limits = {}) => {
    const list = perms.includes('admin') ? PERM_KEYS : perms
    for (const p of list) sources.set(p, [...(sources.get(p) ?? []), source])
    if (list.length && !list.includes('access')) sources.set('access', [...(sources.get('access') ?? []), source])
    if (list.includes('staff.rank')) ceiling = Math.max(ceiling, limits.rank ? book.roles.find((r) => r.id === limits.rank)?.rank ?? 0 : 255)
  }
  if (isOwner) take(['admin'], { kind: 'owner', name: '' })
  for (const r of mine) take(r.perms, { kind: 'rank', name: r.name }, r.limits)
  for (const t of teams) take(t.perms, { kind: 'team', name: t.name }, t.limits)
  if (rule) take(rule.allow, { kind: 'person', name: '' })
  const perms = new Set(sources.keys())
  if (!isOwner) for (const p of rule?.deny ?? []) perms.delete(p)
  if (!perms.has('access')) perms.clear()
  return { perms, sources, rank, maxRank: Math.min(ceiling, rank - 1, 254), suspended: isOwner ? 0 : book.suspended.get(userId) ?? 0, roleName: mine[0]?.name ?? '', roleId: mine[0]?.id ?? '', roleIds: mine.map((r) => r.id), teams, isOwner,
    tokens: [...mine.map((r) => r.id), ...teams.map((t) => 'g:' + t.id), 'u:' + userId] }
}

/** An empty audience is everyone. */
export const fits = (tokens: string[], audience: Audience) => !audience.length || audience.some((a) => tokens.includes(a))
/** People named one by one, who have to be looked up even if their rank gives nothing. */
export const namedPeople = (book: Book) => new Set([...book.teams.flatMap((t) => t.people.map((p) => p.id)), ...book.rules.map((r) => r.userId)])
