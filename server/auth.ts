import type { Context } from 'hono'
import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Person } from '../shared/types.ts'
import { all, DEMO, get, newId, run, sha } from './db.ts'
import { fail, str } from './input.ts'
import * as roblox from './roblox.ts'

export const PUBLIC_URL = (process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, '')
const secure = PUBLIC_URL.startsWith('https://')
const cookie = { httpOnly: true, sameSite: 'Lax', path: '/', secure } as const
const MONTH = 30 * 86400_000

/** Proves that someone controls the server. New on every start unless SETUP_CODE is set. */
export const SETUP_CODE = process.env.SETUP_CODE || randomBytes(6).toString('hex')
export const needsOwner = () => !get('SELECT 1 FROM users WHERE instance_owner=1')
export const sameSecret = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)))

export function savePerson(p: Person) {
  run(`INSERT INTO users(id,username,display_name,avatar) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET username=excluded.username,
    display_name=excluded.display_name, avatar=CASE WHEN excluded.avatar='' THEN avatar ELSE excluded.avatar END`, p.id, p.username, p.displayName, p.avatar)
}

export function signIn(c: Context, userId: number) {
  const token = randomBytes(32).toString('base64url')
  run('DELETE FROM auth_sessions WHERE expires_at<?', Date.now())
  run('INSERT INTO auth_sessions VALUES(?,?,?)', sha(token), userId, Date.now() + MONTH)
  setCookie(c, 'bp_session', token, { ...cookie, maxAge: MONTH / 1000 })
}

export function currentUser(c: Context): (Person & { instanceOwner: boolean }) | null {
  const token = getCookie(c, 'bp_session')
  const u = token
    ? get('SELECT u.* FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires_at>?', sha(token), Date.now())
    : DEMO ? get('SELECT * FROM users WHERE instance_owner=1') : undefined
  return u ? { id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar, instanceOwner: !!u.instance_owner } : null
}

/** Refreshes a person's rank in every company of this install. */
async function refreshRoles(userId: number) {
  for (const w of all('SELECT id, group_id, owner_id FROM workspaces')) {
    const now = await roblox.userRoles(userId, w.group_id).catch(() => null)
    if (!now) continue // Roblox is down: keep what the last sync said.
    if (!now.length && w.owner_id !== userId) { run('DELETE FROM members WHERE wid=? AND user_id=?', w.id, userId); continue }
    run('INSERT INTO members VALUES(?,?,?) ON CONFLICT DO UPDATE SET roles=excluded.roles', w.id, userId, JSON.stringify(now))
  }
}

async function finish(c: Context, p: Person, setupCode?: string) {
  const claim = needsOwner()
  if (claim && !(setupCode && sameSecret(setupCode, SETUP_CODE))) fail('The setup code is wrong. You can find it in the server log.', 403)
  if (!p.avatar) p.avatar = (await roblox.avatars([p.id])).get(p.id) ?? ''
  savePerson(p)
  if (claim) run('UPDATE users SET instance_owner=1 WHERE id=?', p.id)
  await refreshRoles(p.id)
  signIn(c, p.id)
}

const hits = new Map<string, { n: number; until: number }>()
export function limit(c: Context, key: string, max: number, ms = 60_000) {
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } }
  const fwd = process.env.TRUST_PROXY === '1' ? c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() : undefined
  const id = key + (fwd ?? env?.incoming?.socket?.remoteAddress ?? '')
  const now = Date.now()
  if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k)
  const h = hits.get(id)
  if (!h || h.until < now) { hits.set(id, { n: 1, until: now + ms }); return }
  if (++h.n > max) fail('Too many attempts. Wait a minute and try again.', 429)
}

const flows = new Map<string, { verifier: string; next: string; expires: number }>()

export const auth = new Hono()

// Way 1: the code from the server log. Reading that log means controlling the server, so it opens the owner's account and
// nobody else's. It is how the first person gets in, and the way back if signing in with Roblox stops working.
auth.post('/code', async (c) => {
  limit(c, 'code', 8)
  const { username, setupCode } = await c.req.json()
  if (!sameSecret(String(setupCode ?? '').trim(), SETUP_CODE)) fail('The setup code is wrong. You can find it in the server log.', 403)
  const p = await roblox.userByName(str(username, 'Username', 40).replace(/^@/, ''))
  if (!needsOwner() && !get('SELECT 1 FROM users WHERE id=? AND instance_owner=1', p.id)) fail('The code is only for the owner of this server. Everyone else signs in with Roblox.', 403)
  await finish(c, p, String(setupCode).trim())
  return c.json({ ok: true })
})

// Way 2: the official "Sign in with Roblox" button.
auth.get('/roblox', (c) => {
  if (!roblox.oauthEnabled()) fail('Sign in with Roblox is not configured.', 404)
  limit(c, 'oauth', 20)
  for (const [k, v] of flows) if (v.expires < Date.now()) flows.delete(k)
  const state = randomBytes(24).toString('base64url')
  const verifier = randomBytes(48).toString('base64url')
  const next = c.req.query('next') ?? ''
  flows.set(state, { verifier, next: /^\/f\/[\w-]+\/[\w-]+$/.test(next) ? next : '/', expires: Date.now() + 10 * 60_000 })
  setCookie(c, 'bp_state', state, { ...cookie, maxAge: 600 })
  return c.redirect(roblox.authorizeUrl(`${PUBLIC_URL}/api/auth/callback`, state, createHash('sha256').update(verifier).digest('base64url')))
})
// The setup code is stored for a moment so it never travels in a URL.
auth.post('/setup-code', async (c) => {
  limit(c, 'setup', 10)
  const { setupCode } = await c.req.json()
  if (!sameSecret(String(setupCode ?? '').trim(), SETUP_CODE)) fail('The setup code is wrong. You can find it in the server log.', 403)
  setCookie(c, 'bp_setup', String(setupCode).trim(), { ...cookie, maxAge: 600 })
  return c.json({ ok: true })
})
auth.get('/callback', async (c) => {
  const state = c.req.query('state') ?? ''
  const flow = flows.get(state)
  flows.delete(state)
  const code = c.req.query('code')
  if (!flow || !code || flow.expires < Date.now() || getCookie(c, 'bp_state') !== state) return c.redirect('/?signin=failed')
  try { await finish(c, await roblox.oauthUser(code, flow.verifier), getCookie(c, 'bp_setup')) } catch { return c.redirect('/?signin=failed') }
  deleteCookie(c, 'bp_setup', { path: '/' })
  return c.redirect(flow.next)
})

auth.post('/logout', (c) => {
  const token = getCookie(c, 'bp_session')
  if (token) run('DELETE FROM auth_sessions WHERE token=?', sha(token))
  deleteCookie(c, 'bp_session', { path: '/' })
  return c.json({ ok: true })
})

export { newId }
