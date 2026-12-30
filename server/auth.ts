import type { Context } from 'hono'
import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import type { Person } from '../shared/types.ts'
import { all, DEMO, get, newId, run, sha } from './db.ts'
import { fail, str } from './input.ts'
import * as roblox from './roblox.ts'
import { secrets } from './workspace.ts'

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

// Automations use our own API as the person who wrote them. The key is new on every start and never leaves this process.
const INSIDE = randomBytes(32).toString('base64url')
export const actAs = (id: number) => ({ 'x-inside': `${id}.${INSIDE}` })
export function currentUser(c: Context): (Person & { instanceOwner: boolean }) | null {
  const inside = c.req.header('x-inside')
  if (inside) { const [id, key] = inside.split('.'), u = sameSecret(key ?? '', INSIDE) ? get('SELECT * FROM users WHERE id=?', Number(id)) : undefined; return u ? { id: u.id, username: u.username, displayName: u.display_name, avatar: u.avatar, instanceOwner: !!u.instance_owner } : null }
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

// Plain words, because Roblox filters random-looking text in profiles.
const WORDS = 'apple river cloud mountain garden window silver forest orange planet coffee bridge summer winter yellow castle ocean pencil rocket basket candle desert flower guitar island jacket kitchen ladder market number paper rabbit school table valley water zebra bottle carpet dinner engine finger hammer ticket travel button cherry copper cotton'.split(' ')
type Pending = { person: Person; phrase: string; expires: number }
const pending = new Map<string, Pending>()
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

// Way 2: a phrase in the Roblox profile. Roblox only shows descriptions to an API key, so it needs one: the one of the
// server or, when there is a single company here, the one of that company.
export function profileKey(): string {
  if (process.env.ROBLOX_API_KEY) return process.env.ROBLOX_API_KEY
  const companies = all('SELECT id FROM workspaces LIMIT 2')
  return companies.length === 1 ? secrets(companies[0].id).robloxKey ?? '' : ''
}
auth.post('/phrase', async (c) => {
  limit(c, 'phrase', 10)
  if (!profileKey()) fail('Signing in with your profile is not available here.', 404)
  const { username } = await c.req.json()
  const p = await roblox.userByName(str(username, 'Username', 40).replace(/^@/, ''))
  for (const [k, v] of pending) if (v.expires < Date.now()) pending.delete(k)
  if (pending.size > 2000) fail('Too many people are signing in. Try again in a few minutes.', 429)
  const id = randomBytes(24).toString('base64url')
  const phrase = Array.from({ length: 7 }, () => WORDS[randomInt(WORDS.length)]).join(' ')
  pending.set(id, { person: p, phrase, expires: Date.now() + 10 * 60_000 })
  setCookie(c, 'bp_phrase', id, { ...cookie, maxAge: 600 })
  return c.json({ phrase, id: p.id })
})
auth.post('/phrase/check', async (c) => {
  limit(c, 'check', 20)
  const id = getCookie(c, 'bp_phrase') ?? '', p = pending.get(id), key = profileKey()
  if (!p || p.expires < Date.now()) return fail('The phrase expired. Start again to get a new one.')
  if (!key) fail('Signing in with your profile is not available here.', 404)
  const about = (await roblox.about(p.person.id, key)).toLowerCase().replace(/\s+/g, ' ').trim()
  if (!about) fail('Roblox shows no description in your profile. Save it, and check in your Roblox privacy settings that everyone can see it.')
  if (!about.includes(p.phrase)) fail("The phrase isn't in your profile yet. Save it in About and try again.")
  await finish(c, p.person)
  pending.delete(id)
  deleteCookie(c, 'bp_phrase', { path: '/' })
  return c.json({ ok: true })
})

// Way 3: the official "Sign in with Roblox" button.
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
