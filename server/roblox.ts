// Everything that talks to Roblox. Reads use the public endpoints, so a workspace works without an API key.
// Changing ranks needs an Open Cloud key with the group:write scope.
import type { Person } from '../shared/types.ts'

export class RobloxError extends Error {
  status: number
  constructor(message: string, status = 502) { super(message); this.status = status }
}

async function call(url: string, init: RequestInit = {}) {
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000) }) }
    catch { throw new RobloxError('Roblox did not answer. Try again in a moment.') }
    if (res.ok) return res.json() as Promise<any>
    if (res.status === 429 && attempt < 3) { await new Promise((r) => setTimeout(r, 1500 * 2 ** attempt)); continue }
    // The log says what Roblox answered; the person only gets a sentence. The query is left out because it can carry an account.
    console.error(`Roblox ${res.status} on ${init.method ?? 'GET'} ${url.split('?')[0]}: ${(await res.text().catch(() => '')).slice(0, 200)}`)
    if (res.status === 404 || res.status === 400) throw new RobloxError('Roblox could not find that.', 404)
    if (res.status === 401 || res.status === 403) throw new RobloxError('Roblox refused. Check that the API key is valid and has enough permissions in the group.', 403)
    throw new RobloxError(`Roblox answered with an error (${res.status}).`)
  }
}
const post = (body: unknown, headers: Record<string, string> = {}) =>
  ({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

export async function groupInfo(groupId: string) {
  const g = await call(`https://groups.roblox.com/v1/groups/${groupId}`)
  return { id: String(g.id), name: String(g.name), memberCount: Number(g.memberCount) }
}

export async function groupIcon(groupId: string): Promise<string> {
  const r = await call(`https://thumbnails.roblox.com/v1/groups/icons?groupIds=${groupId}&size=150x150&format=Png`).catch(() => null)
  return r?.data?.[0]?.imageUrl ?? ''
}

export async function groupRoles(groupId: string) {
  const r = await call(`https://groups.roblox.com/v1/groups/${groupId}/roles`)
  return (r.roles as any[]).filter((x) => x.rank > 0).map((x) => ({ id: String(x.id), name: String(x.name), rank: Number(x.rank), memberCount: Number(x.memberCount ?? 0) }))
}

export async function roleMembers(groupId: string, roleId: string): Promise<Person[]> {
  const out: Person[] = []
  let cursor = ''
  do {
    const r = await call(`https://groups.roblox.com/v1/groups/${groupId}/roles/${roleId}/users?limit=100&cursor=${encodeURIComponent(cursor)}`)
    for (const u of r.data) out.push({ id: Number(u.userId), username: u.username, displayName: u.displayName ?? u.username, avatar: '' })
    cursor = r.nextPageCursor ?? ''
  } while (cursor)
  return out
}

/** The same list through Open Cloud. It also works when the group hides its members, which new groups do by default. */
export async function roleMembersWithKey(groupId: string, roleId: string, apiKey: string): Promise<Person[]> {
  const ids: number[] = []
  let pageToken = ''
  do {
    const q = new URLSearchParams({ maxPageSize: '100', filter: `role == 'groups/${groupId}/roles/${roleId}'`, ...(pageToken && { pageToken }) })
    const r = await call(`https://apis.roblox.com/cloud/v2/groups/${groupId}/memberships?${q}`, { headers: { 'x-api-key': apiKey } })
    for (const m of r.groupMemberships ?? []) ids.push(Number(String(m.user).split('/').pop()))
    pageToken = r.nextPageToken ?? ''
  } while (pageToken)
  const out: Person[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const r = await call('https://users.roblox.com/v1/users', post({ userIds: ids.slice(i, i + 100), excludeBannedUsers: false }))
    for (const u of r.data ?? []) out.push({ id: Number(u.id), username: u.name, displayName: u.displayName ?? u.name, avatar: '' })
  }
  return out
}

/** Role ids a user holds in a group. Roblox only lists the highest one here; a sync adds the rest. */
export async function userRoles(userId: number, groupId: string): Promise<string[]> {
  const r = await call(`https://groups.roblox.com/v2/users/${userId}/groups/roles`)
  return (r.data as any[]).filter((x) => String(x.group.id) === groupId).flatMap((x) => (x.roles ?? [x.role]).map((y: any) => String(y.id)))
}

export async function userByName(username: string) {
  const r = await call('https://users.roblox.com/v1/usernames/users', post({ usernames: [username], excludeBannedUsers: true }))
  if (!r.data?.[0]) throw new RobloxError('There is no Roblox user with that name.', 404)
  return userById(r.data[0].id)
}
export async function userById(id: number): Promise<Person> {
  const u = await call(`https://users.roblox.com/v1/users/${id}`)
  return { id: Number(u.id), username: u.name, displayName: u.displayName, avatar: '' }
}

/** The description in a profile, or an empty text if it is hidden. Roblox only gives it to an API key. */
export async function about(id: number, apiKey: string): Promise<string> {
  return String((await call(`https://apis.roblox.com/cloud/v2/users/${id}`, { headers: { 'x-api-key': apiKey } })).about ?? '')
}

export async function avatars(ids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  for (let i = 0; i < ids.length; i += 100) {
    const r = await call(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids.slice(i, i + 100).join(',')}&size=150x150&format=Png`).catch(() => null)
    for (const t of r?.data ?? []) if (t.imageUrl) out.set(Number(t.targetId), t.imageUrl)
  }
  return out
}

/** When someone joined the group, or an empty text. Needs an API key that can read the group. */
export async function joinedAt(groupId: string, userId: number, apiKey: string): Promise<string> {
  const q = new URLSearchParams({ maxPageSize: '1', filter: `user == 'users/${userId}'` })
  const r = await call(`https://apis.roblox.com/cloud/v2/groups/${groupId}/memberships?${q}`, { headers: { 'x-api-key': apiKey } })
  return r.groupMemberships?.[0]?.createTime ?? ''
}

/** The rank everyone in a group has. It has the same number in all of them and can't be given or taken away. */
export const BASE_ROLE = '12884901889'

/** Gives a member a new rank: adds the new role first, then removes the old one, so nobody is left without a rank. */
export async function changeRole(groupId: string, userId: number, from: string, to: string, apiKey: string) {
  const base = 'https://apis.roblox.com/cloud/v2'
  const headers = { 'x-api-key': apiKey }
  const q = new URLSearchParams({ maxPageSize: '1', filter: `user == 'users/${userId}'` })
  const found = await call(`${base}/groups/${groupId}/memberships?${q}`, { headers })
  const path = found.groupMemberships?.[0]?.path
  if (!path) throw new RobloxError('That person is no longer in the group.', 404)
  if (to !== BASE_ROLE) await call(`${base}/${path}:assignRole`, post({ role: `groups/${groupId}/roles/${to}` }, headers))
  if (from !== BASE_ROLE) try { await call(`${base}/${path}:unassignRole`, post({ role: `groups/${groupId}/roles/${from}` }, headers)) }
  catch { throw new RobloxError('The new rank was added, but Roblox did not remove the old one. Remove it from the group page.') }
}

// ---- Sign in with Roblox (OAuth 2.0 with PKCE) ----
const OAUTH = 'https://apis.roblox.com/oauth/v1'
export const oauthEnabled = () => !!(process.env.ROBLOX_CLIENT_ID && process.env.ROBLOX_CLIENT_SECRET)

export function authorizeUrl(redirect: string, state: string, challenge: string) {
  return `${OAUTH}/authorize?` + new URLSearchParams({
    client_id: process.env.ROBLOX_CLIENT_ID!, redirect_uri: redirect, response_type: 'code',
    scope: 'openid profile', state, code_challenge: challenge, code_challenge_method: 'S256',
  })
}
export async function oauthUser(code: string, verifier: string): Promise<Person> {
  const token = await call(`${OAUTH}/token`, { method: 'POST', body: new URLSearchParams({
    grant_type: 'authorization_code', code, code_verifier: verifier,
    client_id: process.env.ROBLOX_CLIENT_ID!, client_secret: process.env.ROBLOX_CLIENT_SECRET!,
  }) })
  const u = await call(`${OAUTH}/userinfo`, { headers: { authorization: `Bearer ${token.access_token}` } })
  return { id: Number(u.sub), username: u.preferred_username, displayName: u.nickname ?? u.preferred_username, avatar: u.picture ?? '' }
}
