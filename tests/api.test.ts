import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.NODE_ENV = 'test'
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'baseplate-'))
process.env.SETUP_CODE = 'let-me-in'
process.env.PUBLIC_URL = 'http://dash.test'
process.env.ROBLOX_CLIENT_ID = 'app'
process.env.ROBLOX_CLIENT_SECRET = 'shh'

// A tiny fake Roblox: group 777 with four ranks.
const ROLES = [{ id: 1, name: 'Member', rank: 1 }, { id: 2, name: 'Crew', rank: 50 }, { id: 3, name: 'Manager', rank: 200 }, { id: 4, name: 'Owner', rank: 255 }]
const USERS: Record<number, { name: string; role: number }> = { 10: { name: 'boss', role: 4 }, 20: { name: 'mia', role: 3 }, 30: { name: 'leo', role: 2 }, 40: { name: 'guest', role: 1 } }
const calls: { url: string; body?: any }[] = []
const realFetch = globalThis.fetch
let down = false, broken = 0
const abouts: Record<number, string> = {}
globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input), json = (x: unknown) => Response.json(x)
  calls.push({ url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
  if (down) return new Response('{}', { status: 500 })
  let m
  if ((m = url.match(/cloud\/v2\/users\/(\d+)$/))) return init.headers['x-api-key'] === 'rbx-key' ? json(abouts[+m[1]] === undefined ? {} : { about: abouts[+m[1]] }) : new Response('{}', { status: 401 })
  if (url.endsWith('/oauth/v1/token')) return json({ access_token: init.body.get('code') })
  if (url.endsWith('/oauth/v1/userinfo')) { const n = init.headers.authorization.slice(7); return json({ sub: Object.keys(USERS).find((id) => USERS[+id].name === n), preferred_username: n, nickname: n }) }
  if (url.endsWith('/usernames/users')) { const n = JSON.parse(init.body).usernames[0]; return json({ data: Object.entries(USERS).filter(([, u]) => u.name === n).map(([id]) => ({ id: +id })) }) }
  if ((m = url.match(/users\.roblox\.com\/v1\/users\/(\d+)/))) return json({ id: +m[1], name: USERS[+m[1]].name, displayName: USERS[+m[1]].name })
  if ((m = url.match(/v2\/users\/(\d+)\/groups/))) return json({ data: [{ group: { id: 777 }, role: ROLES[USERS[+m[1]].role - 1] }] })
  if (url.endsWith('users.roblox.com/v1/users')) return json({ data: JSON.parse(init.body).userIds.map((id: number) => ({ id, name: USERS[id].name, displayName: USERS[id].name })) })
  if (url.includes('/memberships?') && url.includes('role+')) { const role = +url.match(/roles%2F(\d+)/)![1]; return json({ groupMemberships: Object.entries(USERS).filter(([, u]) => u.role === role).map(([id]) => ({ user: 'users/' + id })) }) }
  if (broken && url.includes(`/roles/${broken}/users`)) return new Response('{}', { status: 400 })
  if ((m = url.match(/roles\/(\d+)\/users/))) return json({ data: Object.entries(USERS).filter(([, u]) => u.role === +m![1]).map(([id, u]) => ({ userId: +id, username: u.name, displayName: u.name })) })
  if (url.endsWith('/groups/777/roles')) return json({ roles: ROLES })
  if (url.includes('thumbnails')) return json({ data: [] })
  if (url.includes('/memberships?')) return json({ groupMemberships: [{ path: 'groups/777/memberships/abc' }] })
  if (url.includes('Role')) return json({})
  return new Response('{}', { status: 404 })
}) as typeof fetch
after(() => { globalThis.fetch = realFetch })

const { app } = await import('../server/index.ts')
const { sync } = await import('../server/workspace.ts')
const { all, get, run } = await import('../server/db.ts')
const { rules } = await import('../server/storage.ts')
rules.required = false

class Browser {
  jar = new Map<string, string>()
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const r = await app.request('http://dash.test/api' + path, { method, headers: { cookie: [...this.jar].map((x) => x.join('=')).join('; '), origin: 'http://dash.test', 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); this.jar.set(k, v) }
    return { status: r.status, data: await r.json().catch(() => null) as any }
  }
  async enter(name: string, setupCode?: string) {
    if (setupCode) return this.req('POST', '/auth/code', { username: name, setupCode })
    const go = async (path: string) => {
      const r = await app.request('http://dash.test/api/auth' + path, { headers: { cookie: [...this.jar].map((x) => x.join('=')).join('; ') } })
      for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); this.jar.set(k, v) }
      return r.headers.get('location')!
    }
    const state = new URL(await go('/roblox')).searchParams.get('state')
    return { status: (await go(`/callback?code=${name}&state=${state}`)) === '/' ? 200 : 403, data: null }
  }
}
const boss = new Browser(), mia = new Browser(), leo = new Browser(), guest = new Browser()
let w = ''

before(async () => {
  assert.equal((await new Browser().enter('mia', 'wrong')).status, 403, 'nobody becomes owner without the setup code')
  assert.equal((await boss.enter('boss', 'let-me-in')).status, 200)
  const r = await boss.req('POST', '/workspaces', { name: 'Test Air', groupId: '777', language: 'en', timezone: 'Europe/Madrid' })
  assert.equal(r.status, 200); w = '/w/' + r.data.id
  const { PERM_PRESETS } = await import('../shared/types.ts')
  await boss.req('PUT', w + '/pages', { pages: [{ template: 'home', name: 'Home', icon: 'House' }, { template: 'alliances', name: 'Allies', icon: 'Handshake' }] })
  assert.equal((await boss.req('PUT', w + '/roles', { perms: { 2: PERM_PRESETS.staff, 3: [...PERM_PRESETS.manager, 'staff.rank'] } })).status, 200)
  await new Promise((r) => setTimeout(r, 100)); await sync(r.data.id)
  for (const [b, n] of [[mia, 'mia'], [leo, 'leo'], [guest, 'guest']] as const) assert.equal((await b.enter(n)).status, 200)
})

test('the code from the log only opens the account of the owner', async () => {
  assert.equal((await new Browser().enter('boss', 'let-me-in')).status, 200, 'the owner can come back with it')
  assert.equal((await new Browser().enter('mia', 'let-me-in')).status, 403)
  assert.equal((await new Browser().enter('boss', 'wrong')).status, 403)
})

test('a phrase in the profile opens the account when there is an API key', async () => {
  const b = new Browser()
  assert.equal((await b.req('POST', '/auth/phrase', { username: 'leo' })).status, 404, 'it needs a key')
  assert.equal((await b.req('GET', '/boot')).data.phrase, false)
  assert.equal((await boss.req('PUT', w + '/integrations', { robloxKey: 'rbx-key' })).status, 200)
  assert.equal((await b.req('GET', '/boot')).data.phrase, true)
  const { phrase } = (await b.req('POST', '/auth/phrase', { username: 'leo' })).data
  assert.match((await b.req('POST', '/auth/phrase/check')).data.error, /no description/)
  abouts[30] = 'hello'
  assert.match((await b.req('POST', '/auth/phrase/check')).data.error, /isn't in your profile/)
  abouts[30] = `hello\n ${phrase} `
  assert.equal((await b.req('POST', '/auth/phrase/check')).status, 200)
  assert.equal((await b.req('GET', '/boot')).data.user.id, 30)
  assert.equal((await boss.req('PUT', w + '/integrations', { robloxKey: '' })).status, 200)
})

test('a rank Roblox cannot list does not stop the others or lock anyone out', async () => {
  broken = 2
  assert.equal(await sync(w.slice(3)), 1)
  assert.equal((await leo.req('GET', w)).status, 200, 'someone in that rank stays in')
  assert.equal((await mia.req('GET', w)).status, 200)
  await boss.req('PUT', w + '/integrations', { robloxKey: 'rbx-key' })
  run('DELETE FROM members WHERE user_id=30')
  assert.equal(await sync(w.slice(3)), 0, 'with a key, a hidden member list can be read')
  assert.equal((await leo.req('GET', w)).status, 200)
  await boss.req('PUT', w + '/integrations', { robloxKey: '' })
  broken = 0
})

test('people outside the team can be recommended and given a rank', async () => {
  const look = (b: Browser, username: string) => b.req('POST', w + '/outsiders', { username })
  assert.equal((await look(guest, 'guest')).status, 403, 'only for the team')
  const found = (await look(boss, 'guest')).data
  assert.deepEqual([found.id, found.inTeam, found.inGroup, found.role, found.canPropose], [40, false, true, 'Member', true])
  assert.equal((await look(boss, 'nobody')).status, 404)
  assert.equal((await look(mia, 'leo')).data.inTeam, true)

  const { id } = (await boss.req('POST', w + '/collections', { name: 'Ideas', voting: true, fields: [{ id: 'who', name: 'Who', type: 'member', required: true }] })).data, list = `${w}/collections/${id}/records`
  assert.equal((await mia.req('POST', list, { data: { who: 999 } })).status, 400, 'nobody unknown')
  assert.equal((await mia.req('POST', list, { data: { who: 40 } })).status, 200)
  assert.equal((await mia.req('GET', list)).data[0].who.who.username, 'guest')

  assert.equal((await leo.req('POST', w + '/staff/40/proposals', { roleId: '2', reason: 'x' })).status, 403, 'it still needs permission')
  assert.equal((await mia.req('POST', w + '/staff/40/proposals', { roleId: '2', reason: 'Always helping' })).status, 200)
  const one = (await boss.req('GET', w + '/proposals')).data[0]
  assert.deepEqual([one.person.inTeam, one.from, one.to, one.canDecide], [false, 'Member', 'Crew', true])
  assert.equal((await mia.req('GET', list)).data[0].proposal.status, 'pending')
  assert.equal((await boss.req('GET', w + '/notifications')).data[0].link, 'proposals:')
  await boss.req('PUT', w + '/integrations', { robloxKey: 'rbx-key' })
  assert.equal((await boss.req('POST', w + '/proposals/' + one.id, { status: 'approved' })).status, 200)
  assert.equal((await boss.req('GET', w + '/people')).data.some((p: { id: number }) => p.id === 40), true, 'their new rank puts them on the team')
  // A proposal for a rank they no longer have can't be approved.
  run('DELETE FROM members WHERE user_id=40'); run('DELETE FROM proposals'); USERS[40].role = 1
  await look(boss, 'guest'); await mia.req('POST', w + '/staff/40/proposals', { roleId: '2', reason: 'Again' })
  USERS[40].role = 2
  assert.equal((await boss.req('POST', w + '/proposals/' + (await boss.req('GET', w + '/proposals')).data[0].id, { status: 'approved' })).status, 409)
  USERS[40].role = 1; run('DELETE FROM proposals'); run('DELETE FROM outsiders'); run('DELETE FROM notifications'); run('DELETE FROM staff_log'); run('DELETE FROM collections WHERE id=?', id)
  await boss.req('PUT', w + '/integrations', { robloxKey: '' })
})

test('the rank everyone has is never given or taken away', async () => {
  const { BASE_ROLE, changeRole } = await import('../server/roblox.ts')
  calls.length = 0; await changeRole('777', 40, BASE_ROLE, '2', 'k')
  assert.deepEqual(calls.filter((x) => /Role$/.test(x.url)).map((x) => x.url.split(':').pop()), ['assignRole'])
  calls.length = 0; await changeRole('777', 40, '2', BASE_ROLE, 'k')
  assert.deepEqual(calls.filter((x) => /Role$/.test(x.url)).map((x) => x.url.split(':').pop()), ['unassignRole'])
})

test('documents live in folders and can lead to another page', async () => {
  const folder = (b: Browser, v: object) => b.req('POST', w + '/doc-folders', { kind: 'doc', color: '#0D69AC', roles: [], parentId: '', ...v }), doc = (v: object) => mia.req('POST', w + '/docs', { kind: 'doc', title: 'X', body: 'x', roles: [], ...v })
  assert.equal((await folder(leo, { name: 'No' })).status, 403)
  const hr = (await folder(mia, { name: 'HR', roles: ['3'] })).data.id, inner = (await folder(mia, { name: 'Forms', parentId: hr })).data.id
  await doc({ title: 'Inside', folderId: inner })
  assert.equal((await doc({ title: 'Guide', body: '', url: 'docs.google.com/document/d/1' })).status, 200, 'the https:// is added')
  for (const url of ['javascript:alert(1)', 'data:text/html,x', '//evil', 'nothing']) assert.equal((await doc({ url })).status, 400, url)
  assert.equal((await doc({ body: '' })).status, 400, 'a text or a link')
  const seen = async (b: Browser) => (await b.req('GET', w + '/docs?kind=doc')).data.map((d: { title: string }) => d.title)
  assert.deepEqual(await seen(mia), ['Guide', 'Inside'])
  assert.deepEqual(await seen(leo), ['Guide'], 'a closed folder closes everything inside')
  assert.deepEqual((await leo.req('GET', w + '/doc-folders?kind=doc')).data, [])
  const all = (await mia.req('GET', w + '/docs?kind=doc')).data, one = all[1]; assert.equal(all[0].url, 'https://docs.google.com/document/d/1')
  assert.equal((await leo.req('GET', w + '/docs/' + one.id)).status, 404)
  assert.equal((await mia.req('PUT', w + '/doc-folders/' + hr, { kind: 'doc', name: 'HR', color: '#0D69AC', roles: [], parentId: inner })).status, 400, 'not inside itself')
  assert.equal((await mia.req('DELETE', w + '/doc-folders/' + inner)).status, 409, 'not while there is something inside')
  for (const d of all) await mia.req('DELETE', w + '/docs/' + d.id)
  assert.equal((await mia.req('DELETE', w + '/doc-folders/' + inner)).status, 200); await mia.req('DELETE', w + '/doc-folders/' + hr)
})

test('departments are given from the page of a person', async () => {
  const mk = async (name: string, perms: string[]) => (await boss.req('POST', w + '/teams', { name, color: '#0D69AC', perms, roles: [], people: [] })).data.id as string
  const a = await mk('Security', ['activity.all']), b = await mk('Bosses', ['admin']), at = w + '/access/30/departments'
  assert.equal((await leo.req('GET', w + '/leaderboard')).status, 403)
  assert.equal((await boss.req('GET', w + '/staff/30')).data.canAssign, true); assert.equal((await leo.req('PUT', at, { list: [{ id: a }] })).status, 403)
  assert.equal((await boss.req('PUT', at, { list: [{ id: a }] })).status, 200)
  assert.equal((await leo.req('GET', w + '/leaderboard')).status, 200, 'its permissions are added'); assert.equal((await leo.req('GET', w)).status, 200)
  assert.equal((await leo.req('GET', w + '/notifications')).data[0].kind, 'department-in')
  assert.deepEqual((await boss.req('GET', w + '/staff/30')).data.teams.map((x: { name: string }) => x.name), ['Security'])
  // Someone with permissions can only move people between departments they could have created.
  const { PERM_PRESETS } = await import('../shared/types.ts'); await boss.req('PUT', w + '/roles', { perms: { 3: [...PERM_PRESETS.manager, 'staff.rank', 'permissions'] } })
  assert.deepEqual((await mia.req('GET', at)).data.map((x: { name: string; on: boolean; locked: boolean }) => [x.name, x.on, x.locked]), [['Bosses', false, true], ['Security', true, false]])
  assert.equal((await mia.req('PUT', at, { list: [{ id: a }, { id: b }] })).status, 403)
  assert.equal((await mia.req('PUT', w + '/access/10/departments', { list: [{ id: a }] })).status, 403, 'nobody above them')
  assert.equal((await mia.req('PUT', at, { list: [{ id: a, until: '2020-01-01' }] })).status, 200)
  assert.equal((await leo.req('GET', w + '/leaderboard')).status, 403, 'it ends on its date')
  await boss.req('PUT', w + '/roles', { perms: { 3: [...PERM_PRESETS.manager, 'staff.rank'] } })
  for (const id of [a, b]) await boss.req('DELETE', w + '/teams/' + id); run('DELETE FROM notifications')
})

test('who sees each section', async () => {
  const pages = async (b: Browser) => (await b.req('GET', w)).data.pages as { id: string; name: string; roles: string[] }[], one = (await pages(boss))[1], put = (b: Browser, v: object) => b.req('PUT', `${w}/pages/${one.id}/audience`, { roles: [], editors: [], hidden: false, ...v }), sees = async (b: Browser) => (await pages(b)).some((p) => p.id === one.id)
  assert.equal(await sees(leo), true); assert.equal((await put(leo, {})).status, 403)
  await put(boss, { roles: ['3'] }); assert.equal(await sees(leo), false); assert.equal(await sees(mia), true)
  const { id } = (await boss.req('POST', w + '/teams', { name: 'Security', color: '#0D69AC', perms: ['access'], roles: [], people: [{ id: 30 }] })).data
  await put(boss, { roles: ['g:' + id] }); assert.equal(await sees(leo), true, 'a department works too'); assert.equal(await sees(mia), false); assert.equal(await sees(boss), true)
  await put(boss, { roles: ['u:20'] }); assert.equal(await sees(mia), true); assert.equal(await sees(leo), false)
  await put(boss, { hidden: true }); assert.equal(await sees(mia), false)
  await put(boss, {}); await boss.req('DELETE', w + '/teams/' + id)
})

test('only ranks with access get in', async () => {
  assert.equal((await new Browser().req('GET', w)).status, 401)
  assert.equal((await guest.req('GET', w)).status, 403)
  assert.equal((await leo.req('GET', w)).status, 200)
})
test('writes from another site are refused', async () => {
  assert.equal((await boss.req('PATCH', w, { name: 'x' }, { origin: 'https://evil.test' })).status, 403)
  assert.equal((await boss.req('PATCH', w, { name: 'x' }, { origin: 'null' })).status, 403)
})
test('staff cannot use manager or admin endpoints', async () => {
  for (const [m, p, b] of [['POST', '/posts', { body: 'x' }], ['PUT', '/roles', { perms: {} }], ['GET', '/integrations'], ['GET', '/audit'], ['GET', '/activity?scope=all'], ['GET', '/notices?view=review'], ['POST', '/quotas', {}], ['PUT', '/pages', { pages: [] }], ['POST', '/staff/20/log', { kind: 'note', body: 'x' }], ['POST', '/ingest-key']] as const)
    assert.equal((await leo.req(m, w + p, b)).status, 403, p)
})
test('nobody can raise ranks to their own level or above', async () => {
  assert.equal((await mia.req('POST', w + '/staff/30/rank', { roleId: '3' })).status, 403)
  assert.equal((await mia.req('POST', w + '/staff/10/rank', { roleId: '2' })).status, 403)
  assert.equal((await mia.req('POST', w + '/staff/20/rank', { roleId: '2' })).status, 403)
  assert.equal((await leo.req('POST', w + '/staff/20/rank', { roleId: '2' })).status, 403)
})
test('changing a rank adds the new role before removing the old one', async () => {
  assert.equal((await boss.req('POST', w + '/staff/30/rank', { roleId: '3' })).status, 400, 'needs an API key')
  await boss.req('PUT', w + '/integrations', { robloxKey: 'secret-key' })
  assert.ok(!JSON.stringify((await boss.req('GET', w + '/integrations')).data).includes('secret-key'))
  calls.length = 0
  assert.equal((await boss.req('POST', w + '/staff/30/rank', { roleId: '3' })).status, 200)
  assert.deepEqual(calls.filter((c) => c.url.includes('Role')).map((c) => [c.url.split(':').at(-1), c.body.role]), [['assignRole', 'groups/777/roles/3'], ['unassignRole', 'groups/777/roles/2']])
  await boss.req('POST', w + '/staff/30/rank', { roleId: '2' })
})
test('a failed sync does not lock anyone out', async () => {
  down = true
  await assert.rejects(sync(w.slice(3)))
  down = false
  assert.equal((await leo.req('GET', w)).status, 200)
})
test('canvas blocks are cleaned', async () => {
  const page = (await boss.req('GET', w)).data.pages[0], b = { id: 'a', type: 'button', x: 0, y: 0, w: 4, h: 2, props: { href: 'javascript:alert(1)', text: 'hi', nested: { a: 1 } }, style: { color: 'red;x' } }
  assert.equal((await boss.req('PUT', `${w}/pages/${page.id}/blocks`, { blocks: [b] })).status, 200)
  assert.deepEqual((await boss.req('GET', w)).data.pages[0].blocks[0], { ...b, props: { href: '', text: 'hi' }, style: {} })
  assert.equal((await boss.req('PUT', `${w}/pages/${page.id}/blocks`, { blocks: [{ ...b, x: 22 }] })).status, 400)
  // Blocks moved freely keep their decimals; the edges of the canvas still hold.
  const save = async (x: object) => boss.req('PUT', `${w}/pages/${page.id}/blocks`, { blocks: [{ ...b, ...x }] }), kept = async () => (await boss.req('GET', w)).data.pages.find((p: { id: string }) => p.id === page.id).blocks[0]
  assert.equal((await save({ x: 1.23456, y: 0.5, w: 3.25, h: 2.1 })).status, 200)
  const { x, y, w: wide, h } = await kept(); assert.deepEqual([x, y, wide, h], [1.235, 0.5, 3.25, 2.1])
  for (const bad of [{ x: -0.1 }, { x: 21, w: 3.1 }, { w: 0.1 }, { y: null }, { h: '2' }, { x: Infinity }]) assert.equal((await save(bad)).status, 400, JSON.stringify(bad))
  await save({})
})
test('activity from the game joins pings into one visit and counts for quotas', async () => {
  const { data: { key } } = await boss.req('POST', w + '/ingest-key'), send = (k: string) => new Browser().req('POST', '/ingest/' + w.slice(3), { job: 'j1', players: [30, 40, 999] }, { authorization: 'Bearer ' + k })
  assert.equal((await send('nope')).status, 401)
  assert.deepEqual((await send(key)).data, { counted: 1 })
  run('UPDATE activity SET start=start-3600000'); run('UPDATE stays SET start=start-3600000')
  await send(key)
  const me = (await leo.req('GET', w + '/staff/30/stays?span=all')).data
  assert.equal(me.list.length, 1)
  assert.ok(Math.round((me.list[0].end - me.list[0].start) / 60000) === 60)
  await mia.req('POST', w + '/quotas', { name: 'Play', metric: 'minutes', target: 30, period: 'month', roles: ['2'] })
  const q = (await leo.req('GET', w + '/quotas?scope=all')).data
  assert.equal(q[0].people.length, 1, 'staff only see their own progress')
})
test('the game: people who are away stop counting, short visits count, and testing never does', async () => {
  const { data: { key } } = await boss.req('POST', w + '/ingest-key'), send = (players: object[], more = {}, k = key) => new Browser().req('POST', '/ingest/' + w.slice(3), { job: 'j2', place: '555', name: 'City', players, ...more }, { authorization: 'Bearer ' + k })
  const last = async () => { const v = (await leo.req('GET', w + '/staff/30/stays?span=all')).data.list.find((x: any) => x.game === 'City'); return v?.counts }
  await send([{ id: 30, idle: 0, ago: 0, here: 60 }], { studio: true }); assert.equal(await last(), undefined)
  assert.ok((await boss.req('GET', w + '/tracker')).data.games[0].testedAt)
  assert.equal((await send([{ id: 30, idle: 2, ago: 0, here: 60 }])).data.counted, 1); assert.equal(await last(), 1, 'the first minute counts')
  for (const x of ['activity', 'stays']) run(`UPDATE ${x} SET start=start-1200000 WHERE job='j2'`); assert.equal(await last(), 21)
  assert.equal((await send([{ id: 30, idle: 360, ago: 0, here: 60 }])).data.counted, 0); assert.equal(await last(), 15, 'the six minutes away are taken off')
  assert.equal((await send([{ id: 30, idle: 420, ago: 0, here: 60 }])).data.counted, 0); assert.equal(await last(), 15)
  const whole = (await leo.req('GET', w + '/staff/30/stays?span=all')).data.list.find((x: any) => x.game === 'City'); assert.equal(Math.round((whole.end - whole.start) / 60000), 21, 'they were inside all that time'); assert.equal(whole.live, true)
  assert.equal((await boss.req('PUT', w + '/tracker', { afk: 0 })).status, 200)
  assert.equal((await send([{ id: 30, idle: 9999, ago: 20, here: 30 }])).data.counted, 1, 'it can be turned off')
  assert.equal((await mia.req('PUT', w + '/tracker', { afk: 3 })).status, 403)
  assert.equal((await send([], {}, 'old')).status, 401); assert.ok((await boss.req('GET', w + '/tracker')).data.refused)
  await send([]); assert.equal((await boss.req('GET', w + '/tracker')).data.refused, null)
  // Whoever leaves and comes back starts another one, and going away in the middle does not split it.
  const list = async () => (await leo.req('GET', w + '/staff/30/stays?span=all')).data.list.filter((x: any) => x.game === 'City'); assert.equal((await list()).length, 1); assert.equal((await list())[0].live, false, 'they left twenty seconds ago')
  await send([{ id: 30, idle: 0, ago: 0, here: 5 }]); assert.equal((await list()).length, 2); assert.equal((await leo.req('DELETE', `${w}/activity/stay/${(await list())[0].id}`)).status, 403)
  for (const x of await list()) assert.equal((await boss.req('DELETE', `${w}/activity/stay/${x.id}`)).status, 200); assert.equal((await list()).length, 0); assert.equal(get("SELECT COUNT(*) n FROM activity WHERE job='j2'")!.n, 0, 'and it stops counting')
})
test('the script comes with the address and the group filled in, and without the key', async () => {
  const { model } = await import('../server/tracker.ts'), file = model('https://dash.example/api/ingest/abc', '777')
  assert.ok(file.includes('local ADDRESS = "https://dash.example/api/ingest/abc"') && file.includes('local GROUP_ID = 777') && !file.includes('YOUR-DASHBOARD'))
  assert.ok(file.includes('BaseplateInput') && !file.includes('bp_'))
})
test('small forms: own questions, hidden fields and lists of options', async () => {
  const day = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10), put = (b: Browser, form: unknown, id = 'notice') => b.req('PUT', w + '/dialogs/' + id, { form }), q = { id: 'kind', type: 'list', label: 'Kind', options: ['Holiday', 'Exams'], required: true }
  const ask = (x: object) => leo.req('POST', w + '/notices', { start: day, end: day, reason: 'r', ...x }), base = { title: 'Time out', fields: [{ id: 'kind', q }, { id: 'start' }, { id: 'end' }, { id: 'reason', required: false }] }
  assert.equal((await put(leo, base)).status, 403)
  for (const bad of [{ fields: [{ id: 'nope' }] }, { fields: [{ id: 'start', q: { ...q, id: 'start' } }] }, { fields: [{ id: 'end' }, { id: 'end' }] }]) assert.equal((await put(boss, bad)).status, 400)
  assert.equal((await put(boss, base, 'other')).status, 400)
  assert.equal((await put(boss, { ...base, fields: [{ id: 'start', hidden: true }] })).status, 200); assert.equal((await boss.req('GET', w)).data.dialogs.notice.fields[0].hidden, undefined, 'what is needed can not be hidden')
  const pic = { id: 'a', url: '/uploads/x.png', side: 'top', x: 50, y: 10, w: 80, ratio: 0.5, turn: 0 }
  for (const bad of [{ url: 'javascript:1' }, { w: 'big' }, { side: 'left' }]) assert.equal((await put(boss, { ...base, pics: [{ ...pic, ...bad }] })).status, 400)
  assert.equal((await put(boss, { ...base, frame: { bg: 'red' } })).status, 400)
  assert.equal((await put(boss, { ...base, pics: [{ ...pic, w: 999 }] })).status, 200); assert.equal((await boss.req('GET', w)).data.dialogs.notice.pics[0].w, 200)
  assert.equal((await put(boss, base)).status, 200)
  assert.equal((await ask({})).status, 400, 'a required question'); assert.equal((await ask({ extra: { kind: 'Party' } })).status, 400)
  assert.equal((await ask({ reason: '', extra: { kind: 'Exams', other: 'x' } })).status, 200, 'the reason is optional now')
  const mine = (await leo.req('GET', w + '/notices')).data[0]; assert.deepEqual(mine.extra, [{ id: 'kind', label: 'Kind', type: 'list', value: 'Exams' }])
  assert.deepEqual((await mia.req('GET', w + '/notices?view=review')).data.find((x: any) => x.id === mine.id).extra.length, 1)
  await boss.req('PATCH', w + '/notices/' + mine.id, { status: 'approved' })
  assert.deepEqual((await leo.req('GET', w + '/notices?view=away')).data[0].extra.length, 1); assert.deepEqual((await mia.req('GET', w + '/staff/30/notices')).data[0].extra.length, 1)
  assert.equal((await put(boss, { fields: [{ id: 'reason', options: ['A', 'B'] }] })).status, 200); assert.equal((await ask({ reason: 'C' })).status, 400); assert.equal((await ask({ reason: 'A' })).status, 200)
  assert.equal((await put(boss, null)).status, 200); assert.deepEqual((await boss.req('GET', w)).data.dialogs, {}); assert.equal((await ask({ reason: '' })).status, 400)
  run('DELETE FROM notices')
})
test('quotas marked by hand: the line manager says how much was done', async () => {
  await boss.req('POST', w + '/quotas', { name: 'Flights', metric: 'manual', target: 5, unit: 'flights', period: 'week', roles: ['2'] })
  const q = (await boss.req('GET', w + '/quotas?scope=all')).data.find((x: any) => x.name === 'Flights'), mark = (b: Browser, value: number | null, more = {}, who = 30) => b.req('PUT', `${w}/quotas/${q.id}/marks/${who}`, { value, ...more })
  assert.equal(q.unit, 'flights'); assert.equal(q.people[0].mark, null)
  assert.equal((await mark(leo, 5)).status, 403, 'not your own')
  assert.equal((await mark(mia, 3, { note: 'Good week' })).status, 200); assert.equal((await mark(mia, -1)).status, 400); assert.equal((await mark(boss, 1, {}, 20)).status, 400, 'without that quota')
  const mine = (await leo.req('GET', w + '/quotas')).data.find((x: any) => x.id === q.id); assert.deepEqual([mine.people[0].value, mine.people[0].mark.note, mine.people[0].mark.by, mine.people[0].canMark], [3, 'Good week', 'mia', false])
  await mark(mia, 5, { shift: -1 }); assert.equal((await mia.req('GET', w + '/quotas?scope=team&shift=-1')).data[0].people[0].value, 5); assert.equal((await mia.req('GET', w + '/quotas?scope=team')).data[0].people[0].value, 3, 'each week on its own')
  // Without permission for quotas, only their own people.
  const { PERM_PRESETS } = await import('../shared/types.ts'), manager = [...PERM_PRESETS.manager, 'staff.rank']
  await boss.req('PUT', w + '/roles', { perms: { 3: PERM_PRESETS.staff } }); assert.equal((await mark(mia, 1)).status, 403)
  assert.equal((await boss.req('PATCH', w + '/staff/30/info', { data: { manager: 20 } })).status, 200); assert.equal((await mark(mia, 1)).status, 200); assert.equal((await mia.req('GET', w + '/staff/30/activity')).status, 200)
  await boss.req('PATCH', w + '/staff/30/info', { data: { manager: '' } }); await boss.req('PUT', w + '/roles', { perms: { 3: manager } })
  assert.equal((await mark(mia, null)).status, 200); assert.equal((await mia.req('GET', w + '/quotas?scope=team')).data[0].people[0].mark, null)
  await boss.req('DELETE', w + '/quotas/' + q.id)
})
test('rank proposals: someone proposes and someone else decides', async () => {
  const { PERM_PRESETS } = await import('../shared/types.ts'), ask = (b: Browser, id: number, roleId: string) => b.req('POST', `${w}/staff/${id}/proposals`, { roleId, reason: 'Great work' }), was = (await boss.req('GET', w)).data.roles.find((r: any) => r.id === '3').perms
  assert.equal((await ask(leo, 20, '2')).status, 403); assert.equal((await ask(mia, 30, '3')).status, 403, 'not up to your own rank')
  assert.equal((await ask(mia, 30, '1')).status, 200); assert.equal((await ask(mia, 30, '1')).status, 409)
  const one = (await mia.req('GET', w + '/proposals')).data[0]; assert.equal(one.canDecide, false)
  assert.equal((await mia.req('POST', w + '/proposals/' + one.id, { status: 'approved' })).status, 403, 'not your own proposal')
  assert.deepEqual((await leo.req('GET', w + '/proposals')).data, [], 'the person does not see it'); assert.equal((await leo.req('POST', w + '/proposals/' + one.id, { status: 'approved' })).status, 403)
  assert.equal((await boss.req('POST', w + '/proposals/' + one.id, { status: 'denied', note: 'Not yet' })).status, 200); assert.equal((await boss.req('POST', w + '/proposals/' + one.id, { status: 'approved' })).status, 409)
  assert.ok((await mia.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'proposal-no'))
  calls.length = 0; await ask(mia, 30, '1'); const two = (await boss.req('GET', w + '/proposals')).data[0]; assert.equal(two.up, false)
  assert.equal((await boss.req('POST', w + '/proposals/' + two.id, { status: 'approved' })).status, 200)
  assert.ok(calls.some((x) => x.url.includes(':assignRole')), 'it changes in Roblox')
  run('UPDATE members SET roles=? WHERE user_id=30', '["2"]'); run('DELETE FROM proposals'); void was; void PERM_PRESETS
})
test('sanctions: points, limit, answers and suspensions', async () => {
  const give = (b: Browser, type: string, id = 30) => b.req('POST', `${w}/staff/${id}/sanctions`, { type, reason: 'Late' }), list = async (b: Browser) => b.req('GET', w + '/staff/30/sanctions')
  assert.equal((await give(leo, 'warning', 20)).status, 403); assert.equal((await give(mia, 'warning', 10)).status, 403); assert.equal((await give(mia, 'nope')).status, 400)
  assert.equal((await mia.req('PUT', w + '/discipline', {})).status, 403)
  assert.equal((await give(mia, 'warning')).data.points, 1); assert.equal((await give(mia, 'serious')).data.points, 3)
  assert.ok((await boss.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'sanction-limit')); assert.equal((await boss.req('GET', w + '/sanctions')).data.people[0].points, 3)
  const mine = (await list(leo)).data; assert.equal(mine.items.length, 2); assert.equal(mine.canGive, false); assert.ok((await list(mia)).data.items[0].seenAt)
  const [a, b] = mine.items
  assert.equal((await mia.req('POST', w + `/sanctions/${a.id}/reply`, { text: 'x' })).status, 403); assert.equal((await leo.req('POST', w + `/sanctions/${a.id}/reply`, { text: 'Sorry' })).status, 200); assert.equal((await leo.req('POST', w + `/sanctions/${a.id}/reply`, { text: 'again' })).status, 409)
  assert.equal((await leo.req('POST', w + `/sanctions/${a.id}/revoke`, {})).status, 403); assert.equal((await mia.req('POST', w + `/sanctions/${a.id}/revoke`, { note: 'ok' })).status, 200)
  run('UPDATE sanctions SET expires_at=1 WHERE id=?', b.id); assert.equal((await list(mia)).data.points, 0, 'expired and taken back do not count')
  await give(mia, 'suspension'); const out = await leo.req('GET', w); assert.equal(out.status, 403); assert.match(out.data.error, /^You are suspended until .+\. Late$/)
  assert.ok((await mia.req('GET', w + '/staff')).data.some((p: any) => p.id === 30), 'still in the list'); assert.ok((await mia.req('GET', w + '/staff/30')).data.suspended > Date.now())
  const s = (await list(mia)).data.items[0]; await mia.req('POST', w + `/sanctions/${s.id}/revoke`, {}); assert.equal((await leo.req('GET', w)).status, 200)
  assert.equal((await boss.req('PUT', w + '/discipline', { types: [{ id: 'a', name: 'A', color: '#112233', points: 1, days: 0, suspends: 0 }], limit: 2, show: false })).status, 200); await give(mia, 'a'); assert.equal((await list(leo)).status, 403, 'hidden from the person')
  run('DELETE FROM sanctions'); run("UPDATE workspaces SET discipline=''")
})
test('minutes by hand, for several people at once', async () => {
  const day = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Madrid' }), add = (b: Browser, x: object) => b.req('POST', w + '/activity', { userIds: [20, 30], minutes: 45, date: day, note: 'Event', ...x })
  assert.equal((await add(leo, {})).status, 403)
  assert.equal((await add(boss, { userIds: [] })).status, 400); assert.equal((await add(boss, { userIds: [30, 999] })).status, 404, 'all or nobody')
  assert.equal((await add(boss, {})).data.people, 2)
  const v = (await leo.req('GET', w + '/staff/30/stays?span=all')).data.list.find((x: any) => x.note === 'Event')
  assert.equal(v.author, 'boss'); assert.equal(v.end - v.start, 45 * 60000)
  run("DELETE FROM activity WHERE note='Event'")
})
test('spots cannot be overbooked', async () => {
  await boss.req('PUT', w + '/session-types', { types: [{ name: 'Flight', color: '#0D69AC', slots: [{ name: 'Pilot', count: 1 }] }] })
  const type = (await boss.req('GET', w)).data.sessionTypes[0].id
  assert.equal((await leo.req('POST', w + '/sessions', { typeId: type, start: Date.now() + 1e6, minutes: 30 })).status, 403)
  await mia.req('POST', w + '/sessions', { typeId: type, start: Date.now() + 1e6, minutes: 30 })
  const s = (await leo.req('GET', w + '/sessions')).data[0].id
  assert.equal((await leo.req('POST', `${w}/sessions/${s}/claim`, { slot: 'Pilot' })).status, 200)
  assert.equal((await mia.req('POST', `${w}/sessions/${s}/claim`, { slot: 'Pilot' })).status, 409)
})
test('editing a policy asks for new signatures', async () => {
  const d = { kind: 'policy', title: 'Rules', body: 'one', roles: [] }, { data: { id } } = await mia.req('POST', w + '/docs', d)
  assert.equal((await leo.req('POST', `${w}/docs/${id}/sign`, { version: 1 })).status, 200)
  assert.equal((await leo.req('GET', `${w}/docs/${id}`)).data.signed, true)
  await mia.req('PUT', `${w}/docs/${id}`, { ...d, body: 'two' })
  assert.equal((await leo.req('GET', `${w}/docs/${id}`)).data.signed, false)
  assert.equal((await leo.req('POST', `${w}/docs/${id}/sign`, { version: 1 })).status, 409)
})
test('reasons for time off stay private, and nobody approves their own', async () => {
  const day = new Date(Date.now() + 864e5).toISOString().slice(0, 10)
  await mia.req('POST', w + '/notices', { start: day, end: day, reason: 'private thing' })
  const { id } = (await mia.req('GET', w + '/notices')).data[0]
  assert.equal((await mia.req('PATCH', `${w}/notices/${id}`, { status: 'approved' })).status, 403)
  assert.equal((await boss.req('PATCH', `${w}/notices/${id}`, { status: 'approved' })).status, 200)
  assert.ok(!JSON.stringify((await leo.req('GET', w + '/notices?view=away')).data).includes('private'))
})
test('lists check their fields and owners', async () => {
  const c = (await boss.req('GET', w)).data.collections[0], p = `${w}/collections/${c.id}/records`
  assert.equal((await leo.req('POST', p, { data: {} })).status, 400)
  assert.equal((await leo.req('POST', p, { data: { group: 'A', link: 'javascript:x' } })).status, 400)
  assert.equal((await mia.req('POST', p, { data: { group: 'A', status: 'Active' } })).status, 200)
  const r = (await leo.req('GET', p)).data[0]
  assert.equal((await leo.req('DELETE', `${p}/${r.id}`)).status, 403)
})

test('the menu and the list of sections stay in step', async () => {
  const ws = async () => (await boss.req('GET', w)).data, a = await ws(), [home, allies] = a.pages.map((p: any) => p.id)
  const heading = { id: 'h', kind: 'heading', label: 'Team' }, link = { id: 'l', kind: 'link', label: 'Bad', href: 'javascript:alert(1)' }
  assert.equal((await leo.req('PUT', w + '/nav', a.nav)).status, 403)
  assert.equal((await boss.req('PUT', w + '/nav', { items: [{ id: 'x', kind: 'page', pageId: allies }, heading, link], style: { bg: 'url(x)', width: 300 } })).status, 200)
  let b = await ws()
  assert.deepEqual(b.nav.items.map((i: any) => i.id), ['x', 'h', 'l'])
  assert.equal(b.nav.items[2].href, ''); assert.equal(b.nav.style.bg, ''); assert.equal(b.nav.style.width, 300)
  assert.equal(b.pages.find((p: any) => p.id === home).hidden, true, 'sections out of the menu are hidden')
  assert.equal((await boss.req('PUT', w + '/nav', { items: [heading] })).status, 400)
  await boss.req('PUT', w + '/pages', { pages: [home, allies].map((id) => ({ ...b.pages.find((p: any) => p.id === id), hidden: false })) })
  b = await ws()
  assert.deepEqual(b.nav.items.filter((i: any) => i.kind === 'page').map((i: any) => i.pageId).sort(), [home, allies].sort())
  assert.ok(b.nav.items.some((i: any) => i.id === 'h'), 'headings survive')
})
test('files are checked by their content', async () => {
  const send = (b: Browser, bytes: number[], kind: string) => { const f = new FormData(); f.append('kind', kind); f.append('file', new File([new Uint8Array(bytes)], 'My Font.ttf')); return app.request('http://dash.test/api' + w + '/upload', { method: 'POST', headers: { origin: 'http://dash.test', cookie: [...b.jar].map((x) => x.join('=')).join('; ') }, body: f }) }
  const ttf = [0, 1, 0, 0, ...Array(20).fill(0)], svg = [...'<svg onload=1>'].map((x) => x.charCodeAt(0))
  assert.equal((await send(boss, svg, 'image')).status, 400)
  assert.equal((await send(boss, svg, 'font')).status, 400)
  assert.equal((await send(mia, ttf, 'font')).status, 403)
  assert.equal((await send(boss, ttf, 'font')).status, 200)
  const font = (await boss.req('GET', w)).data.fonts[0]
  assert.equal(font.name, 'My Font')
  assert.equal((await boss.req('PATCH', w, { theme: { headingFont: 'custom:' + font.id } })).status, 200)
  assert.equal((await boss.req('PATCH', w, { theme: { headingFont: "x';}" } })).status, 400)
})
test('the sign-in page only shows a company that asks for it', async () => {
  const look = () => new Browser().req('GET', '/boot').then((r) => r.data.brand)
  assert.equal(await look(), null)
  await boss.req('PATCH', w, { signIn: { on: true, title: 'Hello' }, words: { Wall: 'News', Staff: '' } })
  assert.equal((await look()).signIn.title, 'Hello')
  assert.deepEqual((await boss.req('GET', w)).data.words, { Wall: 'News' })
})

// ---------- Permissions ----------
const ranks = async () => Object.fromEntries((await boss.req('GET', w)).data.roles.map((r: any) => [r.id, r.perms]))
test('teams add permissions, exceptions win, and blocked people stay out', async () => {
  assert.equal((await leo.req('GET', w + '/leaderboard')).status, 403)
  const made = await boss.req('POST', w + '/teams', { name: 'HR', color: '#0D69AC', perms: ['activity.all', 'staff.notes'], roles: [], people: [{ id: 30 }] })
  assert.equal(made.status, 200)
  assert.equal((await leo.req('GET', w + '/leaderboard')).status, 200)
  const why = (await boss.req('GET', w + '/access/30')).data
  assert.deepEqual(why.sources['activity.all'], [{ kind: 'team', name: 'HR' }])
  await boss.req('PUT', w + '/access/30', { allow: [], deny: ['activity.all'] })
  assert.equal((await leo.req('GET', w + '/leaderboard')).status, 403, 'a denied permission wins over the team')
  await boss.req('PUT', w + '/access/30', { allow: [], deny: ['access'] })
  assert.equal((await leo.req('GET', w)).status, 403)
  await boss.req('PUT', w + '/access/30', { allow: [], deny: [] })
  await boss.req('PUT', w + '/teams/' + made.data.id, { name: 'HR', color: '#0D69AC', perms: ['activity.all'], people: [{ id: 30, until: '2020-01-01' }] })
  assert.equal((await leo.req('GET', w + '/leaderboard')).status, 403, 'expired members lose it')
})
test('someone in a team gets in even when their rank has no access, and survives a sync', async () => {
  assert.equal((await guest.req('GET', w)).status, 403)
  assert.equal((await boss.req('POST', w + '/people/find', { username: '@guest' })).data.id, 40)
  await boss.req('POST', w + '/teams', { name: 'Helpers', color: '#0D69AC', perms: ['wall.view'], people: [{ id: 40 }] })
  await sync(w.slice(3))
  assert.equal((await guest.req('GET', w)).status, 200)
  const helpers = (await boss.req('GET', w + '/permissions')).data.teams.find((x: any) => x.name === 'Helpers')
  await boss.req('DELETE', w + '/teams/' + helpers.id)
  assert.equal((await guest.req('GET', w)).status, 403)
})
test('nobody can hand out more than they have', async () => {
  const p = await ranks()
  await boss.req('PUT', w + '/roles', { perms: { 3: [...p[3], 'permissions'] }, limits: { 3: { rank: '2' } } })
  assert.equal((await mia.req('PUT', w + '/roles', { perms: { 2: [...p[2], 'integrations'] } })).status, 403, 'a permission they lack')
  assert.equal((await mia.req('PUT', w + '/roles', { perms: { 2: ['access', 'admin'] } })).status, 403, 'full control')
  assert.equal((await mia.req('PUT', w + '/roles', { perms: { 3: p[2] } })).status, 403, 'their own rank')
  assert.equal((await mia.req('PUT', w + '/access/20', { allow: ['wall.post'], deny: [] })).status, 403, 'themselves')
  assert.equal((await mia.req('PUT', w + '/access/10', { allow: [], deny: ['access'] })).status, 403, 'the owner')
  assert.equal((await mia.req('POST', w + '/teams', { name: 'X', color: '#0D69AC', perms: ['admin'], people: [{ id: 20 }] })).status, 403)
  assert.equal((await mia.req('POST', w + '/teams', { name: 'X', color: '#0D69AC', perms: ['staff.rank'], people: [{ id: 30 }] })).status, 403, 'ranking without a ceiling')
  assert.equal((await mia.req('PUT', w + '/roles', { perms: { 2: [...p[2], 'wall.post'] } })).status, 200)
  await boss.req('PUT', w + '/roles', { perms: { 2: p[2] } })
})
test('the ceiling for changing ranks is respected', async () => {
  assert.equal((await boss.req('PUT', w + '/roles', { perms: await ranks(), limits: { 3: { rank: '1' } } })).status, 200)
  assert.equal((await mia.req('POST', w + '/staff/30/rank', { roleId: '1' })).status, 403, 'leo is above the ceiling')
  await boss.req('PUT', w + '/roles', { perms: await ranks(), limits: {} })
})
test('seeing as someone else only looks', async () => {
  const as = { 'x-view-as': '2' }
  const seen = await boss.req('GET', w, undefined, as)
  assert.equal(seen.data.me.perms.includes('wall.post'), false); assert.equal(seen.data.me.isOwner, false)
  assert.equal((await boss.req('GET', w + '/audit', undefined, as)).status, 403)
  assert.equal((await boss.req('POST', w + '/posts', { body: 'x' }, as)).status, 403)
  assert.equal((await leo.req('GET', w, undefined, { 'x-view-as': '3' })).status, 403)
})
test('a canvas can be shared with chosen people only', async () => {
  const pages = (await boss.req('GET', w)).data.pages, put = (b: Browser, id: string) => b.req('PUT', `${w}/pages/${id}/blocks`, { blocks: [] })
  await boss.req('PUT', w + '/pages', { pages: pages.map((p: any, i: number) => ({ ...p, editors: i === 0 ? ['u:30'] : [] })) })
  assert.equal((await put(leo, pages[0].id)).status, 200)
  assert.equal((await put(leo, pages[1].id)).status, 403)
  assert.equal((await mia.req('PUT', `${w}/pages/${pages[0].id}/blocks`, { blocks: [] })).status, 403)
})

// ---------- Forms ----------
test('forms: conditions, grading, one answer each, review and rank', async () => {
  const fields = [
    { id: 'a', type: 'one', label: 'Been staff?', required: true, options: ['Yes', 'No'] },
    { id: 'b', type: 'long', label: 'Where?', required: true, min: 5, showIf: { id: 'a', values: ['Yes'] } },
    { id: 'c', type: 'many', label: 'Pick', required: true, options: ['1', '2', '3'], correct: ['1', '2'], points: 3 },
  ]
  assert.equal((await leo.req('POST', w + '/forms', { name: 'X' })).status, 403)
  const { data: { id } } = await boss.req('POST', w + '/forms', { name: 'Join us', fields, settings: {} })
  const wid = w.slice(3), url = `/forms/${wid}/join-us`, send = (b: Browser, answers: object) => b.req('POST', url, { answers })
  assert.equal((await send(guest, { a: 'No', c: ['1'] })).status, 403, 'closed until it is opened')
  assert.equal((await boss.req('PUT', `${w}/forms/${id}`, { open: true, settings: { who: 'anyone', once: true, acceptRole: '2', reviewers: ['u:30'] } })).status, 200)
  const shown = await guest.req('GET', url)
  assert.ok(!JSON.stringify(shown.data.form.fields).includes('correct'), 'the right answers never leave the server')
  assert.equal((await new Browser().req('GET', url)).data.why, 'signin')
  assert.equal((await send(new Browser(), { a: 'No', c: ['1'] })).status, 403)
  assert.equal((await send(guest, { a: 'Yes', c: ['1'] })).status, 400, 'the condition applies')
  assert.equal((await send(guest, { a: 'No', c: ['9'] })).status, 400)
  assert.equal((await send(guest, { a: 'No', b: 'should be dropped', c: ['2', '1'] })).status, 200)
  assert.equal((await send(guest, { a: 'No', c: ['1'] })).status, 403)
  assert.equal((await mia.req('GET', `${w}/forms/${id}/submissions`)).status, 200)
  const [s] = (await leo.req('GET', `${w}/forms/${id}/submissions`)).data
  assert.equal(s.score, 3)
  const full = (await leo.req('GET', `${w}/forms/${id}/submissions/${s.id}`)).data
  assert.deepEqual(full.answers, { a: 'No', c: ['2', '1'] })
  assert.equal((await guest.req('GET', `${w}/forms/${id}/submissions`)).status, 403)
  await leo.req('POST', `${w}/forms/${id}/submissions/${s.id}/vote`, { value: 1 })
  calls.length = 0
  const done = await leo.req('POST', `${w}/forms/${id}/submissions/${s.id}/decide`, { status: 'accepted', reply: 'Welcome!', rank: true })
  assert.deepEqual(done.data, { ranked: 'Crew' })
  assert.ok(calls.some((c) => c.url.endsWith(':assignRole') && c.body.role === 'groups/777/roles/2'))
  assert.deepEqual((await guest.req('GET', url)).data.mine.map((m: any) => [m.status, m.reply]), [['accepted', 'Welcome!']])
  assert.equal((await guest.req('GET', w)).status, 200, 'the new rank already lets them in')
})
test('forms: only someone who can give a rank can put it as a reward', async () => {
  const p = await ranks()
  await boss.req('PUT', w + '/roles', { perms: { 3: [...p[3].filter((x: string) => x !== 'staff.rank'), 'forms.manage'] } })
  const { data: { id } } = await mia.req('POST', w + '/forms', { name: 'Sneaky' })
  assert.equal((await mia.req('PUT', `${w}/forms/${id}`, { settings: { acceptRole: '3' } })).status, 403)
  assert.equal((await mia.req('PUT', `${w}/forms/${id}`, { open: true, settings: { who: 'staff', audience: ['3'] } })).status, 200)
  assert.equal((await leo.req('GET', `/forms/${w.slice(3)}/sneaky`)).data.why, 'This form is only for part of the team.')
  assert.equal((await new Browser().req('GET', `/forms/${w.slice(3)}/sneaky`)).data.form, null, 'nothing is shown before signing in')
})
test('forms: anonymous answers keep no name', async () => {
  const { data: { id } } = await boss.req('POST', w + '/forms', { name: 'Ideas', fields: [{ id: 'q', type: 'long', label: 'Idea', required: true }] })
  await boss.req('PUT', `${w}/forms/${id}`, { open: true, settings: { who: 'anonymous' } })
  assert.equal((await leo.req('POST', `/forms/${w.slice(3)}/ideas`, { answers: { q: 'More pizza' } })).status, 200)
  assert.equal((await boss.req('GET', `${w}/forms/${id}/submissions`)).data[0].person, null)
  assert.equal((await import('../server/db.ts')).get("SELECT user_id FROM submissions WHERE form_id=?", id)!.user_id, null)
})

// ---------- Working together ----------
test('two people saving the same canvas: the second one is warned, and nothing is lost', async () => {
  const page = (await boss.req('GET', w)).data.pages[1], url = `${w}/pages/${page.id}`, one = (id: string) => [{ id, type: 'text', x: 0, y: 0, w: 4, h: 2, props: { text: id }, style: {} }]
  assert.equal((await boss.req('PUT', url + '/blocks', { blocks: one('first'), rev: page.rev })).data.rev, page.rev + 1)
  assert.equal((await boss.req('PUT', url + '/blocks', { blocks: one('second'), rev: page.rev })).status, 409)
  assert.equal((await boss.req('PUT', url + '/blocks', { blocks: one('second'), rev: page.rev, force: true })).status, 200)
  const old = (await boss.req('GET', url + '/versions')).data
  assert.deepEqual(old.slice(0, 2).map((v: any) => v.blocks[0].id), ['second', 'first'])
  assert.equal((await leo.req('GET', url + '/versions')).status, 403)
})
test('hidden blocks are only sent to who can edit them', async () => {
  const page = (await boss.req('GET', w)).data.pages[1]
  await boss.req('PUT', `${w}/pages/${page.id}/blocks`, { blocks: [{ id: 's', type: 'text', x: 0, y: 0, w: 4, h: 2, hidden: true, props: { text: 'surprise' }, style: {} }] })
  assert.ok(JSON.stringify((await boss.req('GET', w)).data.pages).includes('surprise'))
  assert.ok(!JSON.stringify((await leo.req('GET', w)).data.pages).includes('surprise'))
})
test('mentions, reviews and policies reach the right people', async () => {
  const kinds = async (b: Browser) => (await b.req('GET', w + '/notifications')).data.map((n: any) => n.kind)
  await boss.req('POST', w + '/notifications/seen'); await leo.req('POST', w + '/notifications/seen')
  const before = (await kinds(mia)).length
  await boss.req('POST', w + '/posts', { body: 'Well done @leo and @nobody' })
  assert.equal((await kinds(leo))[0], 'mention'); assert.equal((await kinds(mia)).length, before)
  await boss.req('POST', w + '/docs', { kind: 'policy', title: 'New rules', body: 'x', roles: ['3'] })
  assert.equal((await kinds(mia))[0], 'policy'); assert.equal((await kinds(leo))[0], 'mention', 'not for those who can not read it')
})
test('search respects permissions', async () => {
  const look = async (b: Browser, q: string) => (await b.req('GET', `${w}/search?q=${encodeURIComponent(q)}`)).data
  assert.equal((await look(boss, 'new rules')).docs.length, 1); assert.equal((await look(leo, 'new rules')).docs.length, 0)
  assert.deepEqual((await look(leo, 'mia')).people.map((p: any) => p.username), ['mia'])
  assert.equal((await look(boss, '%%')).docs.length, 0, 'wildcards are plain text')
})
test('a reaction can be given and taken back', async () => {
  const id = (await leo.req('GET', w + '/posts')).data[0].id, now = async () => (await leo.req('GET', w + '/posts')).data[0].reactions
  await leo.req('POST', `${w}/posts/${id}/react`, { emoji: '🎉' }); await mia.req('POST', `${w}/posts/${id}/react`, { emoji: '🎉' })
  assert.deepEqual(await now(), [{ emoji: '🎉', n: 2, mine: true, who: 'leo, mia' }])
  await leo.req('POST', `${w}/posts/${id}/react`, { emoji: '🎉' }); assert.equal((await now())[0].n, 1)
  assert.equal((await leo.req('POST', `${w}/posts/${id}/react`, { emoji: '<b>' })).status, 400)
})
test('a design travels with its lists and pictures, and without private things', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d', 'hex'), f = new FormData(); f.append('file', new File([png], 'a.png'))
  const { url } = await (await app.request('http://dash.test/api' + w + '/upload', { method: 'POST', headers: { origin: 'http://dash.test', cookie: [...boss.jar].map((x) => x.join('=')).join('; ') }, body: f })).json() as any
  const { pages, collections } = (await boss.req('GET', w)).data
  await boss.req('PUT', `${w}/pages/${pages[1].id}/blocks`, { blocks: [{ id: 'i', type: 'image', x: 0, y: 0, w: 4, h: 4, props: { src: url }, style: {} }, { id: 'c', type: 'collection', x: 0, y: 4, w: 4, h: 4, props: { collectionId: collections[0].id }, style: {} }] })
  const file = (await boss.req('GET', w + '/design')).data
  assert.ok(file.files[url]); assert.ok(!/secret-key|robloxKey|"answers"/.test(JSON.stringify(file)))
  assert.equal((await leo.req('GET', w + '/design')).status, 403)
  const { data: other } = await boss.req('POST', '/workspaces', { name: 'Second', groupId: '777', language: 'en', timezone: 'UTC' }), v = '/w/' + other.id
  assert.equal((await boss.req('POST', v + '/design', { design: file, look: true, pages: [1] })).status, 200)
  const got = (await boss.req('GET', v)).data, [img, list] = got.pages[0].blocks
  assert.notEqual(img.props.src, url); assert.match(img.props.src, /^\/uploads\/[0-9a-f]+\.png$/)
  assert.equal(got.collections.length, 1); assert.equal(list.props.collectionId, got.collections[0].id); assert.notEqual(list.props.collectionId, collections[0].id)
  const bad = structuredClone(file); bad.files[url] = Buffer.from('<svg onload=1>').toString('base64')
  await boss.req('POST', v + '/design', { design: bad, pages: [1] })
  assert.equal((await boss.req('GET', v)).data.pages[1].blocks[0].props.src, '', 'files that are not pictures are dropped')
  await boss.req('DELETE', v, { name: 'Second' })
})

// ---------- The page of each person ----------
test('people fill in their own details, and only the ones left to them', async () => {
  const put = (b: Browser, id: number, body: object) => b.req('PATCH', `${w}/staff/${id}/info`, body), value = (r: any, id: string) => r.data.fields.find((f: any) => f.id === id)?.value
  assert.equal((await put(leo, 30, { about: 'Hi', cover: '#112233', data: { discord: '@leo.air', birthday: '02-29', timezone: 'Asia/Tokyo' } })).status, 200)
  const page = await mia.req('GET', w + '/staff/30')
  assert.equal(value(page, 'discord'), 'leo.air'); assert.equal(value(page, 'birthday'), '02-29'); assert.equal(page.data.about, 'Hi')
  assert.equal((await put(leo, 30, { data: { joined: '2020-01-01' } })).status, 403, 'the date is for managers')
  assert.equal((await put(leo, 20, { about: 'x' })).status, 403); assert.equal((await put(mia, 10, { about: 'x' })).status, 403, 'not the owner')
  assert.equal((await put(mia, 30, { data: { joined: '2020-01-01', manager: 20 } })).status, 200)
  assert.deepEqual((await leo.req('GET', w + '/staff/20')).data.reports.map((p: any) => p.id), [30])
  assert.equal((await put(boss, 20, { data: { manager: 30 } })).status, 400, 'nobody ends up above themselves')
  for (const data of [{ birthday: '2009-02-03' }, { birthday: '13-40' }, { timezone: 'Mars/Base' }, { discord: '<b>' }, { joined: '2999-01-01' }, { nothing: 'x' }, { username: 'x' }]) assert.ok((await put(boss, 30, { data })).status >= 400, JSON.stringify(data))
  await put(leo, 30, { coverImage: 'https://tracker.test/x.png' }); assert.equal((await leo.req('GET', w + '/staff/30')).data.coverImage, '', 'only uploaded pictures')
  await put(leo, 30, { data: { birthday: '' } }); assert.equal(value(await leo.req('GET', w + '/staff/30'), 'birthday'), undefined)
})
test('the company decides the details and who reads them', async () => {
  const start = (await boss.req('GET', w)).data.profile, own = { id: 'plane', kind: 'select', name: 'Plane', options: ['A320', 'B737'], edit: 'self', view: ['3'] }
  assert.equal((await leo.req('PUT', w + '/profile-fields', { fields: [own] })).status, 403)
  assert.equal((await boss.req('PUT', w + '/profile-fields', { fields: [...start.map((f: any) => (f.id === 'manager' ? { ...f, view: ['3'] } : f)), own] })).status, 200)
  assert.equal((await leo.req('PATCH', w + '/staff/30/info', { data: { plane: 'Concorde' } })).status, 400)
  assert.equal((await leo.req('PATCH', w + '/staff/30/info', { data: { plane: 'A320' } })).status, 200)
  const has = async (b: Browser, id: number) => (await b.req('GET', `${w}/staff/${id}`)).data.fields.some((f: any) => f.id === 'plane')
  assert.ok(await has(leo, 30), 'their own'); assert.ok(await has(mia, 30)); assert.ok(!(await has(leo, 20)))
  assert.deepEqual((await leo.req('GET', w + '/staff/20')).data.reports, [], 'the chain is as private as its field')
  assert.equal((await boss.req('PUT', w + '/profile-fields', { fields: [own, own] })).status, 400)
})
test('activity, history and time off keep what is private', async () => {
  assert.equal((await leo.req('GET', w + '/staff/20/activity')).status, 403)
  const mine = await leo.req('GET', w + '/staff/30/activity'); assert.equal(mine.status, 200); assert.equal(mine.data.weeks.length, 12)
  await mia.req('POST', w + '/staff/30/log', { kind: 'note', body: 'private words' })
  assert.ok(JSON.stringify((await mia.req('GET', w + '/staff/30/log')).data).includes('private words'))
  assert.ok((await leo.req('GET', w + '/staff/30/log')).data.every((x: any) => x.kind === 'rank'), 'they only see their rank changes')
  const day = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10)
  await mia.req('POST', w + '/notices', { start: day, end: day, reason: 'personal thing' })
  const seen = (await leo.req('GET', w + '/staff/20/notices')).data
  assert.ok(seen.every((n: any) => n.status === 'approved' && !n.reason)); assert.ok(JSON.stringify((await mia.req('GET', w + '/staff/20/notices')).data).includes('personal thing'))
  assert.equal((await guest.req('GET', w + '/staff/30')).status, 403)
})

// ---------- Small blocks ----------
const place = (type: string, props = {}, extra = {}) => ({ id: 'w-' + type, type, x: 0, y: 0, w: 6, h: 6, props, style: {}, ...extra })
test('polls: one vote each, hidden until you vote, only where the poll can be seen', async () => {
  const pages = (await boss.req('GET', w)).data.pages, put = (b: object[], n = 1) => boss.req('PUT', `${w}/pages/${pages[n].id}/blocks`, { blocks: b }), url = w + '/polls/w-poll', props = { question: 'Day?', options: 'Fri\nSat\nSat\n' }
  await put([place('poll', props)])
  assert.equal((await leo.req('POST', url, { choice: 'Sun' })).status, 400)
  await mia.req('POST', url, { choice: 'Sat' })
  assert.deepEqual((await leo.req('GET', url)).data, { live: true, total: 1, votes: null, mine: '' })
  await leo.req('POST', url, { choice: 'Fri' }); await leo.req('POST', url, { choice: 'Sat' })
  assert.deepEqual((await leo.req('GET', url)).data, { live: true, total: 2, votes: { Sat: 2 }, mine: 'Sat' })
  await put([place('poll', { ...props, closed: true })]); assert.equal((await leo.req('POST', url, { choice: 'Fri' })).status, 400)
  await put([place('poll', props, { hidden: true })]); assert.equal((await leo.req('GET', url)).data.live, false); assert.equal((await leo.req('POST', url, { choice: 'Fri' })).status, 404)
})
test('small blocks ask for the same permissions as the lists they come from', async () => {
  const get = async (b: Browser, x: string) => (await b.req('GET', w + '/widget/' + x)).status
  for (const x of ['days?scope=all', 'hours?scope=all', 'groups', 'quotas', 'signatures', 'goal/none']) { assert.equal(await get(leo, x), 403, x); assert.equal(await get(mia, x), 200, x) }
  for (const x of ['days', 'hours', 'hosts', 'birthdays', 'newcomers', 'times', 'org', 'career', 'answers']) { assert.equal(await get(leo, x), 200, x); assert.equal(await get(guest, x), 403, x) }
  assert.equal((await leo.req('GET', w + '/widget/org')).data, null, 'the chain of command is limited to managers')
})
test('the calendar and the hours add up to the minutes of the visits', async () => {
  const wid = w.slice(3), at = Date.now() - 3 * 86400_000
  run("DELETE FROM activity WHERE wid=? AND user_id=30", wid); run('INSERT INTO activity(id,wid,user_id,start,end,job) VALUES(?,?,?,?,?,?)', 'long', wid, 30, at, at + 26 * 3600_000, 'x')
  const sum = (x: number[]) => x.reduce((a, b) => a + b, 0), days = (await leo.req('GET', w + '/widget/days?weeks=6')).data, hours = (await leo.req('GET', w + '/widget/hours')).data
  assert.equal(hours.length, 24); assert.ok(Math.abs(sum(hours) - 26 * 60) <= 24); assert.ok(Math.abs(sum(days.map((d: any) => d.minutes)) - 26 * 60) <= 3); assert.ok(days.every((d: any) => d.minutes <= 24 * 60))
  assert.equal(new Date(days[0].date).getUTCDay(), 1, 'weeks start on Monday')
})
test('requirements to go up: who meets them, who does not, and who can see it', async () => {
  const need = { from: ['2'], minutes: 60, days: 14, hosted: 0, attended: 0, quotas: 1, clean: true, form: '', strict: true }, put = (b: Browser, promotion: object) => b.req('PUT', w + '/promotion', { promotion }), DAY = 86400_000
  run('DELETE FROM sanctions'); run('DELETE FROM proposals'); run('DELETE FROM activity WHERE user_id=30'); run('DELETE FROM quotas'); run('DELETE FROM rank_since'); run("DELETE FROM staff_log WHERE user_id=30"); run('UPDATE members SET roles=? WHERE user_id=30', '["2"]')
  assert.equal((await put(leo, { 3: need })).status, 403); assert.equal((await put(boss, { 3: { ...need, from: [] } })).status, 400); assert.equal((await put(boss, { 3: { ...need, from: ['3'] } })).status, 400, 'not from the rank itself')
  assert.equal((await put(boss, { 3: need })).status, 200); assert.equal((await boss.req('GET', w)).data.promotion[3].days, 14)
  const next = async (b: Browser, q = '') => (await b.req('GET', w + '/staff/30/next' + q)).data, by = (n: any) => Object.fromEntries(n.checks.map((x: any) => [x.key, x.met]))
  let n = (await next(leo)).list[0]; assert.equal(n.roleId, '3'); assert.deepEqual(by(n), { minutes: false, days: false, clean: true }, 'without quotas they are not asked'); assert.equal(n.known, false)
  assert.equal((await leo.req('GET', w + '/staff/20/next')).status, 403); assert.equal((await leo.req('PUT', w + '/staff/30/rank-since', { date: '2020-01-01' })).status, 403)
  assert.equal((await leo.req('GET', w + '/ready')).data.length, 0)
  // Correcting the date makes the earlier hours count.
  const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString().slice(0, 10), play = (d: number, h: number) => run('INSERT INTO activity(id,wid,user_id,start,end,job) VALUES(?,?,?,?,?,?)', `play${d}`, w.slice(3), 30, Date.now() - d * DAY, Date.now() - d * DAY + h * 3600_000, 'x')
  play(100, 9); play(10, 2)
  assert.equal((await boss.req('PUT', w + '/staff/30/rank-since', { date: ago(-3) })).status, 400); assert.equal((await boss.req('PUT', w + '/staff/30/rank-since', { date: ago(20) })).status, 200)
  n = (await next(leo)).list[0]; assert.equal(n.ready, true); assert.equal(n.known, true); assert.equal(n.checks[0].value, 120, 'the hours of before do not count')
  assert.equal((await boss.req('GET', w + '/ready')).data[0].next[0].ready, true); assert.deepEqual((await mia.req('GET', w + '/ready')).data, [], 'only ranks below your own')
  // A quota not met last week, and then excused.
  const q = (await boss.req('POST', w + '/quotas', { name: 'Hours', metric: 'minutes', target: 6000, period: 'week', roles: [] })); assert.equal(q.status, 200)
  assert.equal(by((await next(boss)).list[0]).quotas, false)
  run("INSERT INTO notices(id,wid,user_id,start,end,reason,status,at) VALUES('off',?,30,?,?,'','approved',1)", w.slice(3), ago(14), ago(0)); assert.equal(by((await next(boss)).list[0]).quotas, true, 'time off excuses it'); run("DELETE FROM notices WHERE id='off'")
  run("UPDATE workspaces SET promotion=json_set(promotion,'$.3.quotas',0)")
  // Sanctions: it shows, but not to someone who isn't told about them.
  await mia.req('POST', w + '/staff/30/sanctions', { type: 'warning', reason: 'Late' }); assert.equal(by((await next(leo)).list[0]).clean, false)
  run("UPDATE workspaces SET discipline=?", JSON.stringify({ types: [], limit: 3, show: false })); assert.equal('clean' in by((await next(leo)).list[0]), false); run("UPDATE workspaces SET discipline=''")
  // Strict: nobody but the owner gets around it.
  run('UPDATE workspaces SET promotion=?', JSON.stringify({ 2: { ...need, from: ['1'], quotas: 0 } })); run('UPDATE members SET roles=? WHERE user_id=30', '["1"]'); USERS[30].role = 1
  await boss.req('PUT', w + '/roles', { perms: { 1: ['access'] } })
  const ask = (b: Browser) => b.req('POST', w + '/staff/30/proposals', { roleId: '2', reason: 'x' }), no = await ask(mia); assert.equal(no.status, 409); assert.match(no.data.error, /does not meet the requirements/)
  run("UPDATE workspaces SET dialogs='{}'"); assert.deepEqual((await ask(boss)).data, { ok: true })
  const p = (await boss.req('GET', w + '/proposals')).data[0]; assert.equal(p.checks.length, 3); assert.equal((await boss.req('GET', w + '/ready')).data.find((x: any) => x.person.id === 30).asked, '2')
  // Approving it starts the count again, and keeps what was met that day.
  assert.equal((await boss.req('POST', w + '/proposals/' + p.id, { status: 'approved' })).status, 200)
  assert.equal((await boss.req('GET', w + '/proposals')).data[0].checks.length, 3)
  const since = get('SELECT * FROM rank_since WHERE user_id=30')!; assert.equal(since.role_id, '2'); assert.ok(Date.now() - since.at < 5000); assert.equal(since.sure, 1)
  USERS[30].role = 2; await boss.req('PUT', w + '/roles', { perms: { 1: [] } }); run("UPDATE workspaces SET promotion='{}'"); run('DELETE FROM sanctions'); run('DELETE FROM proposals'); run('DELETE FROM quotas'); run("DELETE FROM activity WHERE id LIKE 'play%'")
})
const reset = () => { for (const x of ['sanctions', 'proposals', 'notices', 'notifications', 'person_info', 'person_rules', 'teams', 'tasks', 'courses']) run(`DELETE FROM ${x}`); run('UPDATE members SET roles=? WHERE user_id=30', '["2"]'); run('UPDATE members SET roles=? WHERE user_id=20', '["3"]'); USERS[30].role = 2; USERS[20].role = 3 }
test('whoever runs a department looks after its people, and only them', async () => {
  const { PERM_PRESETS } = await import('../shared/types.ts'); reset()
  await boss.req('PUT', w + '/roles', { perms: { 1: ['access'], 2: PERM_PRESETS.staff, 3: PERM_PRESETS.staff } }); await new Promise((r) => setTimeout(r, 150))
  const id = (await boss.req('POST', w + '/teams', { name: 'Security', color: '#112233', perms: ['access'], roles: [], people: [{ id: 20 }] })).data.id, dep = async (b: Browser) => (await b.req('GET', w + '/departments')).data.find((x: any) => x.id === id), add = (b: Browser, x: number) => b.req('POST', `${w}/departments/${id}/people`, { id: x })
  assert.equal((await dep(mia)).canManage, false); assert.equal((await add(mia, 30)).status, 403, 'being in it is not running it')
  assert.equal((await mia.req('GET', w + '/staff/30/activity')).status, 403); assert.equal((await mia.req('GET', w + '/notices?view=review')).status, 403)
  await boss.req('PUT', w + '/teams/' + id, { name: 'Security', color: '#112233', perms: ['access'], roles: [], people: [{ id: 20, head: true }] })
  assert.ok((await mia.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'department-head')); assert.equal((await mia.req('GET', w)).data.me.leads, true)
  assert.equal((await add(mia, 10)).status, 403, 'not someone above'); assert.equal((await add(mia, 20)).status, 409); assert.equal((await add(leo, 40)).status, 403)
  assert.equal((await mia.req('GET', w + '/staff/30/activity')).status, 403, 'not their person yet')
  assert.equal((await add(mia, 30)).status, 200); assert.equal((await dep(leo)).people.length, 2)
  assert.equal((await mia.req('GET', w + '/staff/30/activity')).status, 200); assert.equal((await mia.req('GET', w + '/staff/30')).data.leads, true); assert.equal((await mia.req('GET', w + '/staff/40/activity')).status, 403)
  // Time off: they see and decide on the one of their people.
  const day = new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10)
  await leo.req('POST', w + '/notices', { start: day, end: day, reason: 'Trip' }); await guest.req('POST', w + '/notices', { start: day, end: day, reason: 'x' }); run("INSERT INTO notices(id,wid,user_id,start,end,reason,at) VALUES('other',?,10,?,?,'Private',1)", w.slice(3), day, day)
  const asks = (await mia.req('GET', w + '/notices?view=review')).data; assert.deepEqual(asks.map((x: any) => [x.person.id, x.reason]), [[30, 'Trip']])
  assert.equal((await mia.req('PATCH', w + '/notices/other', { status: 'approved' })).status, 403); assert.equal((await mia.req('PATCH', w + '/notices/' + asks[0].id, { status: 'approved' })).status, 200)
  // They can propose, and not name other heads or change what the department can do.
  assert.equal((await mia.req('POST', w + '/staff/30/proposals', { roleId: '1', reason: 'x' })).status, 200); assert.equal((await mia.req('PUT', w + '/teams/' + id, { name: 'x' })).status, 403)
  // Assigning departments from a person keeps who runs them.
  await boss.req('PUT', w + '/access/20/departments', { list: [{ id, until: day }] }); assert.equal((await dep(boss)).people.find((x: any) => x.id === 20).head, true)
  assert.equal((await mia.req('DELETE', `${w}/departments/${id}/people/20`)).status, 403); assert.equal((await mia.req('DELETE', `${w}/departments/${id}/people/30`)).status, 200); assert.equal((await mia.req('GET', w + '/staff/30/activity')).status, 403)
  // A department that can do more than its head can give stays out of their hands.
  run('UPDATE teams SET perms=? WHERE id=?', '["access","staff.rank"]', id); run('UPDATE teams SET limits=? WHERE id=?', '{"rank":"3"}', id); assert.equal((await add(mia, 30)).status, 403)
  run('DELETE FROM teams')
})
test('tasks: who can give them, see them, take them and finish them', async () => {
  reset(); const make = (b: Browser, x: object) => b.req('POST', w + '/tasks', { title: 'Do it', ...x }), list = async (b: Browser) => (await b.req('GET', w + '/tasks')).data, one = async (b: Browser, id: string) => (await list(b)).find((x: any) => x.id === id)
  assert.equal((await make(leo, { people: [30] })).status, 200, 'anyone can write their own'); assert.equal((await make(leo, { people: [20] })).status, 403); assert.equal((await make(leo, { people: [] })).status, 400)
  assert.equal((await list(mia)).length, 0, 'the ones of others are not seen'); assert.equal((await list(boss)).length, 1)
  const id = (await make(boss, { people: [30], due: '2026-01-01', steps: [{ text: 'One' }, { text: 'Two' }] })).data.id
  assert.ok((await leo.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'task' && x.link === 'task:' + id))
  const put = (b: Browser, v: object, t = id) => b.req('PATCH', w + '/tasks/' + t, v)
  assert.equal((await put(mia, { status: 'done' })).status, 404); assert.equal((await put(leo, { step: { i: 0, text: 'One', done: true } })).status, 200); assert.equal((await put(leo, { step: { i: 0, text: 'Other', done: true } })).status, 409)
  assert.equal((await leo.req('PUT', w + '/tasks/' + id, { title: 'Mine now', people: [30] })).status, 403); assert.equal((await leo.req('DELETE', w + '/tasks/' + id)).status, 403)
  const { remindTasks } = await import('../server/tasks.ts'); remindTasks(); remindTasks(); assert.equal((await leo.req('GET', w + '/notifications')).data.filter((x: any) => x.kind === 'task-due').length, 1, 'only once')
  assert.equal((await put(leo, { status: 'done' })).status, 200); assert.ok((await boss.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'task-done')); assert.equal((await one(leo, id)).steps[0].done, true)
  // For a whole department: the first one takes it.
  run('INSERT INTO teams(id,wid,name,color,perms,roles,people) VALUES(?,?,?,?,?,?,?)', 'dep', w.slice(3), 'Dep', '#112233', '["access"]', '[]', '[{"id":20,"head":true},{"id":30}]')
  const all = (await make(mia, { teamId: 'dep', people: [] })).data.id; assert.ok(all); assert.equal((await make(leo, { teamId: 'dep', people: [30] })).status, 403)
  assert.equal((await one(leo, all)).canTake, true); assert.equal((await one(guest, all)), undefined); assert.equal((await put(guest, { take: true }, all)).status, 404); assert.equal((await put(leo, { take: true }, all)).status, 200); assert.equal((await put(mia, { take: true }, all)).status, 409)
  assert.equal((await make(mia, { people: [30] })).status, 200, 'whoever runs it gives tasks to its people'); assert.equal((await make(mia, { people: [10] })).status, 403)
  run('DELETE FROM tasks'); run('DELETE FROM teams')
})
test('courses: lessons, an exam that keeps its answers, and the practical part', async () => {
  reset(); const course = { name: 'Security', color: '#112233', open: true, roles: ['2'], practical: true, lessons: [{ id: 'a', title: 'One', body: 'x' }, { id: 'b', title: 'Two', body: 'y' }], exam: { pass: 60, wait: 2, questions: [{ id: 'q', text: 'Q', options: ['no', 'yes'], right: 1 }, { id: 'r', text: 'R', options: ['yes', 'no'], right: 0 }] } }
  assert.equal((await leo.req('POST', w + '/courses', course)).status, 403); const id = (await boss.req('POST', w + '/courses', course)).data.id, at = w + '/courses/' + id; assert.ok(id)
  assert.equal((await guest.req('GET', at)).status, 404, 'not for their rank'); assert.equal((await guest.req('GET', w + '/courses')).data.length, 0)
  const seen = (await leo.req('GET', at)).data; assert.ok(!JSON.stringify(seen.exam).includes('right'), 'the answers stay on the server'); assert.equal((await boss.req('GET', at)).data.exam.questions[0].right, 1)
  const exam = (answers: unknown[]) => leo.req('POST', at + '/exam', { answers }), read = (l: string) => leo.req('POST', `${at}/lessons/${l}`, { done: true })
  assert.equal((await exam([1, 0])).status, 400, 'lessons first'); await read('a'); assert.equal((await read('b')).data.state, 'started'); assert.equal((await read('zz')).status, 404)
  assert.equal((await exam([1, null])).status, 400); const bad = (await exam([0, 0])).data; assert.equal(bad.score, 50); assert.equal(bad.passed, false); assert.equal((await exam([1, 0])).status, 429, 'has to wait')
  run('UPDATE course_people SET tried_at=1'); const good = (await exam([1, 0])).data; assert.equal(good.passed, true); assert.equal(good.state, 'waiting')
  assert.ok((await boss.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'course-waiting' && x.link === 'course:' + id))
  // It counts to go up only once it is signed off.
  run('UPDATE workspaces SET promotion=?', JSON.stringify({ 3: { from: ['2'], minutes: 0, days: 0, hosted: 0, attended: 0, quotas: 0, clean: false, form: '', courses: [id], strict: true } }))
  const need = async () => (await leo.req('GET', w + '/staff/30/next')).data.list[0].checks[0]; assert.deepEqual([(await need()).met, (await need()).name], [false, 'Security'])
  assert.equal((await leo.req('POST', at + '/people/30', { passed: true })).status, 403); assert.equal((await mia.req('GET', at)).status, 404)
  assert.equal((await boss.req('GET', at + '/people')).data[0].state, 'waiting'); assert.equal((await boss.req('POST', at + '/people/30', { passed: true })).status, 200)
  assert.equal((await need()).met, true); assert.equal((await leo.req('GET', w + '/staff/30/courses')).data.length, 1); assert.ok((await leo.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'course-passed'))
  await boss.req('POST', at + '/people/30', { passed: false }); assert.equal((await need()).met, false, 'taken back')
  run("UPDATE workspaces SET promotion='{}'"); run('DELETE FROM courses'); reset()
})
test('documents bring their first words, without the formatting', async () => {
  const id = (await boss.req('POST', w + '/docs', { kind: 'doc', title: 'Grid', body: '# Hello\n\n- One **thing**\n- [Two](https://x.y)\n', roles: [], folderId: '', url: '' })).data.id
  assert.equal((await boss.req('GET', w + '/docs?kind=doc')).data.find((d: any) => d.id === id).excerpt, 'Hello\nOne thing\nTwo'); await boss.req('DELETE', w + '/docs/' + id)
})
test('folders can have a banner', async () => {
  const make = (banner: unknown) => boss.req('POST', w + '/doc-folders', { kind: 'doc', name: 'Banner', color: '#0D69AC', roles: [], parentId: '', banner }), seen = async (id: string) => (await boss.req('GET', w + '/doc-folders?kind=doc')).data.find((f: any) => f.id === id).banner
  assert.equal((await make({ kind: 'image', image: '', text: '' })).status, 400); assert.equal((await make({ kind: 'image', image: 'javascript:alert(1)', text: '' })).status, 400); assert.equal((await make({ kind: 'x' })).status, 400)
  const id = (await make({ kind: 'image', image: 'https://x.y/a.png', text: 'Hi' })).data.id; assert.deepEqual(await seen(id), { kind: 'image', image: 'https://x.y/a.png', text: 'Hi' })
  await boss.req('PUT', w + '/doc-folders/' + id, { kind: 'doc', name: 'Banner', color: '#0D69AC', roles: [], parentId: '', banner: null }); assert.equal(await seen(id), null); await boss.req('DELETE', w + '/doc-folders/' + id)
})
test('approved time off can be revoked, keeping the days already taken', async () => {
  reset(); const ago = (d: number) => new Date(Date.now() - d * 86400_000).toISOString().slice(0, 10), put = (id: string, start: string, end: string, status: string) => run('INSERT INTO notices(id,wid,user_id,start,end,reason,status,at) VALUES(?,?,30,?,?,?,?,1)', id, w.slice(3), start, end, 'x', status), revoke = (b: Browser, id: string) => b.req('PATCH', w + '/notices/' + id, { status: 'revoked', note: 'We need you' }), row = (id: string) => get('SELECT * FROM notices WHERE id=?', id)!
  put('next', ago(-2), ago(-6), 'approved'); put('now', ago(3), ago(-3), 'approved'); put('old', ago(9), ago(7), 'approved'); put('ask', ago(-2), ago(-3), 'pending')
  assert.equal((await revoke(leo, 'next')).status, 403); assert.equal((await revoke(boss, 'old')).status, 409); assert.equal((await revoke(boss, 'ask')).status, 409); assert.equal((await revoke(boss, 'nope')).status, 404)
  assert.equal((await revoke(boss, 'next')).status, 200); assert.equal(row('next').status, 'revoked'); assert.equal((await boss.req('PATCH', w + '/notices/next', { status: 'approved' })).status, 409)
  assert.equal((await revoke(boss, 'now')).status, 200); assert.equal(row('now').status, 'approved'); assert.ok(row('now').end < ago(0)); assert.equal((await boss.req('GET', w + '/stat/away')).data.value, 0)
  assert.equal((await leo.req('GET', w + '/notifications')).data.filter((x: any) => x.kind === 'notice-revoked' && x.data.note === 'We need you').length, 2)
  assert.equal((await leo.req('GET', w + '/notices?view=mine')).data.find((x: any) => x.id === 'next').note, 'We need you'); run('DELETE FROM notices')
})
test('documents can be downloaded as a PDF, only by who can read them', async () => {
  const id = (await boss.req('POST', w + '/docs', { kind: 'doc', title: 'Guía: LR/MR "x"', body: '# Hi\n\n- One **two** 🎉\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n![x](https://other.site/a.png)', roles: ['3'], folderId: '', url: '' })).data.id
  const pdf = (b: Browser) => app.request(`http://dash.test/api${w}/docs/${id}/pdf`, { headers: { cookie: [...b.jar].map((x) => x.join('=')).join('; ') } })
  const r = await pdf(boss); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/pdf'); assert.match(r.headers.get('content-disposition')!, /filename\*=UTF-8''Gu%C3%ADa%20LR%20MR%20x\.pdf/)
  assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 5).toString(), '%PDF-'); assert.equal((await pdf(leo)).status, 404); await boss.req('DELETE', w + '/docs/' + id)
})
test('a document keeps every version, and can go back to any of them', async () => {
  reset(); const doc = (title: string, body: string, x = {}) => ({ kind: 'policy', title, body, roles: [], folderId: '', url: '', ...x }), id = (await boss.req('POST', w + '/docs', doc('Rules', 'One\nTwo'))).data.id, at = w + '/docs/' + id
  await leo.req('POST', at + '/sign', { version: 1 }); assert.equal((await leo.req('GET', at)).data.signed, true)
  await boss.req('PUT', at, doc('Rules', 'One\nTwo', { roles: ['2'] })); assert.equal((await boss.req('GET', at + '/versions')).data.length, 1, 'who reads it is not a new version')
  await boss.req('PUT', at, doc('Rules', 'One\nThree')); await boss.req('PUT', at, doc('House rules', 'One\nThree'))
  const list = (await boss.req('GET', at + '/versions')).data; assert.deepEqual(list.map((v: any) => [v.title, v.body]), [['House rules', 'One\nThree'], ['Rules', 'One\nThree'], ['Rules', 'One\nTwo']]); assert.equal(list[0].id, ''); assert.equal(list[2].person.username, 'boss')
  assert.equal((await leo.req('GET', at + '/versions')).status, 403); assert.equal((await leo.req('POST', `${at}/versions/${list[2].id}`)).status, 403); assert.equal((await boss.req('POST', at + '/versions/nope')).status, 404)
  assert.equal((await boss.req('POST', `${at}/versions/${list[2].id}`)).status, 200); const now = (await leo.req('GET', at)).data; assert.deepEqual([now.title, now.body, now.signed], ['Rules', 'One\nTwo', false], 'the text changed, so it is signed again')
  assert.equal((await boss.req('GET', at + '/versions')).data.length, 4); await boss.req('DELETE', at); assert.equal(get('SELECT COUNT(*) n FROM doc_versions WHERE doc_id=?', id)!.n, 0)
})
test('comparing two texts shows the words that changed', async () => {
  const { compare, diff } = await import('../shared/diff.ts'), show = (a: string, b: string) => compare(a, b).map((l) => [l.kind, l.kind === 'gap' ? l.n : l.parts.map(([k, x]) => (k === 'in' ? `+${x}` : k === 'out' ? `-${x}` : x)).join('')])
  assert.deepEqual(show('a\nWork two hours a week\nc', 'a\nWork three hours a week\nc\nd'), [['same', 'a'], ['edit', 'Work -two+three hours a week'], ['same', 'c'], ['in', '+d']])
  assert.deepEqual(show('1\n2\n3\n4\n5\n6', '1\n2\n3\n4\n5\n7'), [['gap', 3], ['same', '4'], ['same', '5'], ['out', '-6'], ['in', '+7']]); assert.deepEqual(show('x', 'x'), [['same', 'x']])
  for (let i = 0; i < 200; i++) { const r = () => Array.from({ length: Math.floor(Math.random() * 9) }, () => 'abc'[Math.floor(Math.random() * 3)]), a = r(), b = r(), d = diff(a, b); assert.deepEqual(d.filter((x) => x.kind !== 'in').flatMap((x) => x.items), a); assert.deepEqual(d.filter((x) => x.kind !== 'out').flatMap((x) => x.items), b) }
})
const HOUR = 3600_000, wipe = () => { reset(); for (const x of ['automations', 'staff_seen', 'activity', 'quotas', 'sessions', 'staff_log']) run(`DELETE FROM ${x}`) }
const played = (u: number, start: number, minutes: number) => run('INSERT INTO activity(id,wid,user_id,start,end) VALUES(?,?,?,?,?)', `${u}-${start}-${Math.random()}`, w.slice(3), u, start, start + minutes * 60_000)
test('the weekly report adds up, and hides sanctions from who cannot read them', async () => {
  wipe(); const { period, localDay } = await import('../server/time.ts'), { sendReports } = await import('../server/report.ts'), z = 'Europe/Madrid', [from] = period(z, 'week', Date.now(), -1), [before] = period(z, 'week', Date.now(), -2), wid = w.slice(3)
  played(30, from + 10 * HOUR, 90); played(20, from + 30 * HOUR, 30); played(30, before + 10 * HOUR, 60)
  run("INSERT INTO quotas(id,wid,name,metric,target,period,roles) VALUES('q',?,'Hour','minutes',60,'week','[\"2\",\"3\"]')", wid)
  run("INSERT INTO staff_log(id,wid,user_id,author_id,kind,body,at) VALUES('l',?,30,10,'rank','Crew → Manager',?)", wid, from + HOUR)
  run("INSERT INTO sanctions(id,wid,user_id,author_id,type,name,color,points,reason,at) VALUES('s',?,20,10,'x','Warning','#000000',1,'x',?)", wid, from + HOUR)
  const r = (await boss.req('GET', w + '/report')).data
  assert.deepEqual([r.minutes, r.minutesBefore, r.active, r.days.slice(0, 3)], [120, 60, 2, [90, 30, 0]]); assert.deepEqual(r.quotas.map((q: any) => [q.name, q.done, q.total, q.missed.map((p: any) => p.id)]), [['Hour', 1, 2, [20]]])
  assert.equal(r.top[0].person.id, 30); assert.equal(r.ranks[0].text, 'Crew → Manager'); assert.equal(r.sanctions[0].name, 'Warning'); assert.equal(r.from, localDay(z, from).iso); assert.equal(new Date(r.from).getUTCDay(), 1); assert.ok(!r.idle.some((p: any) => p.id === 30))
  // Any day of the week opens that week.
  assert.equal((await boss.req('GET', `${w}/report?week=${r.to}`)).data.from, r.from); assert.equal((await boss.req('GET', `${w}/report?week=${localDay(z, Date.now()).iso}`)).data.running, true)
  assert.equal((await boss.req('GET', w + '/report?week=2999-01-01')).status, 400); assert.equal((await boss.req('GET', w + '/report?week=x')).status, 400); assert.equal((await leo.req('GET', w + '/report')).status, 403); assert.equal((await leo.req('GET', w + '/report/settings')).status, 403)
  run("INSERT INTO notices(id,wid,user_id,start,end,reason,status,at) VALUES('n',?,20,?,?,'x','approved',1)", wid, r.from, r.from); assert.deepEqual((await boss.req('GET', w + '/report')).data.quotas[0].missed, [], 'time off is not a missed quota'); run('DELETE FROM notices')
  const pdf = await app.request(`http://dash.test/api${w}/report/pdf`, { headers: { cookie: [...boss.jar].map((x) => x.join('=')).join('; ') } }); assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-')
  // The notification: once, on Monday from nine, and only to who can open it.
  const got = async (b: Browser) => (await b.req('GET', w + '/notifications')).data.filter((x: any) => x.kind === 'report').length, [monday] = period(z, 'week')
  sendReports(monday - 60 * HOUR); assert.equal(await got(boss), 0, 'nothing the first time'); sendReports(monday + 8 * HOUR); assert.equal(await got(boss), 0, 'too early'); sendReports(monday + 9.5 * HOUR); sendReports(monday + 10 * HOUR); assert.equal(await got(boss), 1); assert.equal(await got(leo), 0)
  await boss.req('PUT', w + '/report/settings', { on: false, roles: [] }); sendReports(monday + 7 * 24 * HOUR + 12 * HOUR); assert.equal(await got(boss), 1); await boss.req('PUT', w + '/report/settings', { on: true, roles: [] }); wipe()
})
test('automations: two missed quotas give a sanction, once, with the permissions of who wrote it', async () => {
  wipe(); run("UPDATE workspaces SET timezone='UTC'"); const { runAutomations } = await import('../server/automations.ts'), { period } = await import('../server/time.ts'), wid = w.slice(3), week = (n: number) => period('UTC', 'week', Date.now(), n)[0], type = (await boss.req('GET', w)).data.discipline.types[0]
  run("INSERT INTO quotas(id,wid,name,metric,target,period,roles) VALUES('q',?,'Hour','minutes',60,'week','[\"2\",\"3\"]')", wid)
  for (const n of [-4, -3, -2, -1]) played(20, week(n) + 20 * HOUR, 70); played(30, week(-3) + 20 * HOUR, 70)
  const rule = (x = {}) => ({ name: 'Quotas', trigger: { kind: 'quota', n: 2, id: 'q' }, roles: [], actions: [{ kind: 'sanction', id: type.id, text: '{name} missed {n}' }, { kind: 'message', text: 'Hi {name}' }], ...x }), given = () => get('SELECT COUNT(*) n, MAX(reason) reason FROM sanctions')!
  assert.equal((await leo.req('POST', w + '/automations', rule())).status, 403); assert.equal((await leo.req('GET', w + '/automations')).status, 403)
  for (const bad of [{ actions: [] }, { name: '' }, { trigger: { kind: 'quota', n: 0, id: '' } }, { trigger: { kind: 'nope' } }, { actions: [{ kind: 'sanction', id: 'nope' }] }, { actions: [{ kind: 'message', text: '' }] }]) assert.equal((await boss.req('POST', w + '/automations', rule(bad))).status, 400, JSON.stringify(bad))
  assert.equal((await boss.req('POST', w + '/automations', rule({ trigger: { kind: 'quota', n: 2, id: 'gone' } }))).status, 404)
  assert.deepEqual((await boss.req('POST', w + '/automations/preview', rule())).data.people.map((p: any) => p.id), [30])
  // Left out unless asked for.
  const id = (await boss.req('POST', w + '/automations', rule())).data.id; await runAutomations(); assert.equal(given().n, 0)
  await boss.req('PUT', w + '/automations/' + id, rule({ now: true })); assert.equal(given().n, 0); run('DELETE FROM automation_runs')
  await runAutomations(); assert.deepEqual({ ...given() }, { n: 1, reason: 'leo missed 2' }); await runAutomations(); assert.equal(given().n, 1, 'only once')
  assert.ok((await leo.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'auto' && x.data.text === 'Hi leo')); assert.equal((await boss.req('GET', `${w}/automations/${id}/runs`)).data[0].state, 'ok')
  // A third one in a row does nothing new, and the fourth does. Time passes by moving everything back a week.
  const later = () => { for (const [x, c] of [['activity', 'start'], ['activity', 'end']]) run(`UPDATE ${x} SET ${c}=${c}-${7 * 24 * HOUR}`); run("UPDATE automation_runs SET key='week:'||CAST(substr(key,6,13)-? AS INTEGER)||substr(key,19)", 7 * 24 * HOUR); played(20, week(-1) + 20 * HOUR, 70) }
  later(); assert.deepEqual((await boss.req('POST', w + '/automations/preview', rule())).data.people.map((p: any) => p.id), [30], 'three in a row still counts as two'); await runAutomations(); assert.equal(given().n, 1); later(); await runAutomations(); assert.equal(given().n, 2); run('DELETE FROM activity'); run('DELETE FROM sanctions')
  for (const n of [-4, -3, -2, -1]) played(20, week(n) + 20 * HOUR, 70); played(30, week(-3) + 20 * HOUR, 70)
  // Time off that week, and a quota that did not exist yet, are not missed quotas.
  const hits = async () => (await boss.req('POST', w + '/automations/preview', rule())).data.people.length, iso = (n: number) => new Date(week(n) + 12 * HOUR).toISOString().slice(0, 10)
  run("INSERT INTO notices(id,wid,user_id,start,end,reason,status,at) VALUES('n',?,30,?,?,'x','approved',1)", wid, iso(-2), iso(-2)); assert.equal(await hits(), 0); run('DELETE FROM notices'); run('UPDATE quotas SET at=?', week(-2) + HOUR); assert.equal(await hits(), 0); run('UPDATE quotas SET at=0')
  // Mia can write rules, but not give herself what she can't do: a rule of hers fails with her same limits.
  run("DELETE FROM automations"); run('DELETE FROM sanctions'); const perms = get("SELECT perms FROM roles WHERE wid=? AND id='3'", wid)!.perms; run("UPDATE roles SET perms=? WHERE wid=? AND id='3'", JSON.stringify(['access', 'automations']), wid)
  const hers = await mia.req('POST', w + '/automations', rule({ now: true })); assert.equal(hers.status, 200); await runAutomations(); assert.equal(given().n, 0); const run1 = (await mia.req('GET', `${w}/automations/${hers.data.id}/runs`)).data[0]; assert.equal(run1.state, 'failed'); assert.match(run1.detail, /permission/)
  assert.equal((await mia.req('GET', w + '/automations')).data[0].failing, true); run("UPDATE roles SET perms=? WHERE wid=? AND id='3'", perms, wid)
  for (const h of ['30.x', '10.', '10', '10.' + 'a'.repeat(43)]) assert.equal((await new Browser().req('GET', w, undefined, { 'x-inside': h })).status, 401, 'nobody outside can act as another person')
  run("UPDATE workspaces SET timezone='Europe/Madrid'"); wipe()
})
test('automations: the other moments, and stopping before a mistake', async () => {
  wipe(); const { runAutomations, seeStaff } = await import('../server/automations.ts'), wid = w.slice(3), DAY = 24 * HOUR, hits = async (kind: string, n = 0, id = '', roles: string[] = []) => (await boss.req('POST', w + '/automations/preview', { trigger: { kind, n, id }, roles })).data.people.map((p: any) => p.id).sort()
  assert.deepEqual(await hits('inactive', 7), [], 'without any activity the script may be broken')
  played(20, Date.now() - 2 * HOUR, 30); played(30, Date.now() - 9 * DAY, 30); assert.deepEqual(await hits('inactive', 7), [30]); assert.deepEqual(await hits('inactive', 7, '', ['3']), []); assert.deepEqual(await hits('inactive', 10), [])
  const iso = (d: number) => new Date(Date.now() - d * DAY).toISOString().slice(0, 10); run("INSERT INTO notices(id,wid,user_id,start,end,reason,status,at) VALUES('n',?,30,?,?,'x','approved',1)", wid, iso(5), iso(3)); assert.deepEqual(await hits('inactive', 7), [], 'it counts from when they came back'); run('DELETE FROM notices')
  const punish = (id: string, points: number, ago: number, gone: number | null = null) => run("INSERT INTO sanctions(id,wid,user_id,author_id,type,name,color,points,reason,at,expires_at) VALUES(?,?,30,10,'x','x','#000000',?,'x',?,?)", id, wid, points, Date.now() - ago * DAY, gone && Date.now() - gone * DAY)
  punish('a', 2, 9); assert.deepEqual(await hits('points', 3), []); punish('b', 1, 8); assert.deepEqual(await hits('points', 3), [30])
  // The first one expires: they are still over, but nothing new happened.
  punish('c', 2, 7); const p = (await boss.req('POST', w + '/automations', { name: 'P', trigger: { kind: 'points', n: 3, id: '' }, roles: [], actions: [{ kind: 'note', text: '{n}' }] })).data.id; run("UPDATE sanctions SET expires_at=? WHERE id='a'", Date.now() - DAY); await runAutomations(); assert.equal((await boss.req('GET', `${w}/automations/${p}/runs`)).data.length, 0)
  // Someone new: a message, a task and a department.
  run('DELETE FROM automations'); seeStaff(wid); const team = (await boss.req('POST', w + '/teams', { name: 'New ones', color: '#112233', perms: [], roles: [] })).data?.id ?? get('SELECT id FROM teams WHERE wid=?', wid)?.id; assert.ok(team)
  await boss.req('POST', w + '/automations', { name: 'Welcome', trigger: { kind: 'joined', n: 0, id: '' }, roles: [], actions: [{ kind: 'task', text: 'Read, {name}', days: 3 }, { kind: 'department', id: team, days: 5 }, { kind: 'post', text: 'Hello {user}' }, { kind: 'tell', text: '{name} is here' }] })
  await runAutomations(); assert.equal(get('SELECT COUNT(*) n FROM tasks')!.n, 0); run('DELETE FROM staff_seen WHERE user_id=30'); await runAutomations()
  const done = (await boss.req('GET', w + '/automations')).data[0]; assert.deepEqual([done.runs, done.failing], [1, false], JSON.stringify((await boss.req('GET', `${w}/automations/${done.id}/runs`)).data)); assert.equal(get('SELECT title FROM tasks')!.title, 'Read, leo')
  assert.equal((await boss.req('GET', w + '/access/30/departments')).data.find((d: any) => d.id === team).on, true); assert.ok((await boss.req('GET', w + '/posts')).data.some((x: any) => x.body === 'Hello @leo'))
  // More people at once than makes sense: it stops and says so.
  run('DELETE FROM automations'); run('DELETE FROM automation_runs'); const slow = (await boss.req('POST', w + '/automations', { name: 'Big', trigger: { kind: 'course', n: 0, id: '' }, roles: [], actions: [{ kind: 'message', text: 'x' }] })).data.id
  for (let i = 0; i < 12; i++) { run('INSERT INTO courses(id,wid,name,summary,color,open,lessons,exam,practical,at) VALUES(?,?,?,\'\',\'#000000\',1,\'[]\',\'{}\',0,1)', 'c' + i, wid, 'C' + i); run('INSERT INTO course_people(course_id,user_id,passed_at) VALUES(?,30,?)', 'c' + i, 5) }
  await runAutomations(); const big = (await boss.req('GET', w + '/automations')).data.find((a: any) => a.id === slow); assert.deepEqual([big.on, big.paused, big.runs], [false, '12', 0]); assert.ok((await boss.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'auto-paused'))
  await boss.req('PATCH', `${w}/automations/${slow}`, { on: true }); await runAutomations(); assert.equal((await boss.req('GET', w + '/automations')).data[0].runs, 0, 'what already happened is left behind')
  run("DELETE FROM posts WHERE body='Hello @leo'"); run('DELETE FROM courses'); wipe()
})
test('attendance: the game says who came, and whoever missed it does not count', async () => {
  wipe(); run('DELETE FROM claims'); const { checkAttendance } = await import('../server/sessions.ts'), wid = w.slice(3), now = Date.now(), type = get('SELECT * FROM session_types WHERE wid=?', wid)!, slot = JSON.parse(type.slots)[0].name, start = now - 80 * 60_000
  const make = (id: string, at = start) => run('INSERT INTO sessions(id,wid,type_id,title,start,minutes,host_id) VALUES(?,?,?,?,?,60,10)', id, wid, type.id, 'S', at), claim = (id: string, u: number) => run('INSERT INTO claims(session_id,slot,user_id) VALUES(?,?,?)', id, slot, u), state = (id: string, u: number) => get('SELECT state FROM claims WHERE session_id=? AND user_id=?', id, u)!.state
  make('a'); claim('a', 20); claim('a', 30); checkAttendance(now - 10 * 60_000); assert.equal(get("SELECT checked_at FROM sessions WHERE id='a'")!.checked_at, null, 'a while after it ends'); checkAttendance(now)
  assert.equal(state('a', 20), '', 'without activity nobody is marked'); run('DELETE FROM sessions'); make('a'); claim('a', 20); claim('a', 30)
  played(20, start - 5 * 60_000, 60); checkAttendance(now); assert.equal(state('a', 20), 'came'); assert.equal(state('a', 30), 'absent'); assert.equal(get("SELECT minutes m FROM claims WHERE user_id=20")!.m, 55)
  assert.ok((await leo.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'absent')); assert.equal((await boss.req('GET', w + '/notifications')).data.find((x: any) => x.kind === 'attendance').data.came, '1')
  run("INSERT INTO quotas(id,wid,name,metric,target,period,roles) VALUES('q',?,'Go','attended',1,'month','[]')", wid); const done = async (u: number) => (await boss.req('GET', w + '/quotas?scope=all')).data[0].people.find((p: any) => p.person.id === u).value
  // At the very beginning of a month the session may belong to the one before.
  if (new Date(start).getMonth() === new Date(now).getMonth()) { assert.equal(await done(20), 1); assert.equal(await done(30), 0) }
  assert.equal((await leo.req('PUT', w + '/sessions/a/attendance', { userId: 30, state: 'came' })).status, 403); assert.equal((await boss.req('PUT', w + '/sessions/a/attendance', { userId: 30, state: 'late' })).status, 200); run("UPDATE sessions SET checked_at=NULL"); checkAttendance(now); assert.equal(state('a', 30), 'late', 'what a person marks stays')
  // Late, too short, and with time off.
  run('DELETE FROM sessions'); run('DELETE FROM activity'); make('b'); claim('b', 20); claim('b', 30); played(20, start + 20 * 60_000, 30); played(30, start + 50 * 60_000, 9); checkAttendance(now); assert.deepEqual([state('b', 20), state('b', 30)], ['late', 'absent'])
  const day = new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Madrid' }).format(start); run("INSERT INTO notices(id,wid,user_id,start,end,reason,status,at) VALUES('n',?,30,?,?,'x','approved',1)", wid, day, day); run('UPDATE sessions SET checked_at=NULL'); checkAttendance(now); assert.equal(state('b', 30), 'excused'); run('DELETE FROM notices')
  // Someone who came without a spot, and the automation of who misses two.
  run('DELETE FROM claims'); assert.equal((await boss.req('PUT', w + '/sessions/b/attendance', { userId: 30, state: 'came', slot })).status, 200); assert.equal(state('b', 30), 'came'); make('c', now + 9e6); assert.equal((await boss.req('PUT', w + '/sessions/c/attendance', { userId: 30, state: 'came' })).status, 400)
  const hits = async () => (await boss.req('POST', w + '/automations/preview', { trigger: { kind: 'absent', n: 2, id: '' }, roles: [] })).data.people.length; run('DELETE FROM sessions')
  for (const [i, d] of [[1, 40], [2, 5], [3, 3]]) { make('m' + i, now - d * 86400_000); run("INSERT INTO claims(session_id,slot,user_id,state) VALUES(?,?,30,'absent')", 'm' + i, slot); assert.equal(await hits(), i === 3 ? 1 : 0, 'in thirty days') }
  assert.equal((await boss.req('GET', w + '/report')).status, 200); wipe()
})
test('the waiting list: when someone leaves, the next one gets the spot', async () => {
  wipe(); const type = get('SELECT * FROM session_types WHERE wid=?', w.slice(3))!, old = type.slots; run('UPDATE session_types SET slots=? WHERE id=?', JSON.stringify([{ name: 'Pilot', count: 1 }, { name: 'Crew', count: 2 }]), type.id)
  const id = (await boss.req('POST', w + '/sessions', { typeId: type.id, title: 'F1', start: Date.now() + 9e6, minutes: 60 })).data.id, at = `${w}/sessions/${id}`, claim = (b: Browser, slot: string | null, wait = false) => b.req('POST', at + '/claim', { slot, wait }), who = async () => { const s = (await boss.req('GET', at)).data; return [s.claims.map((k: any) => k.person.id + k.slot), s.waiting.map((k: any) => k.person.id)] }
  await claim(mia, 'Pilot'); assert.equal((await claim(leo, 'Pilot')).status, 409); assert.equal((await claim(leo, 'Pilot', true)).data.waiting, true); assert.deepEqual(await who(), [['30Pilot'.replace('30', String(20) === '20' ? String((await mia.req('GET', w)).data.me.id) : '')], [(await leo.req('GET', w)).data.me.id]])
  await claim(mia, 'Crew'); const mid = (await mia.req('GET', w)).data.me.id, lid = (await leo.req('GET', w)).data.me.id; assert.deepEqual((await who())[1], []); assert.ok((await who())[0].includes(lid + 'Pilot')); assert.ok((await leo.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'spot'))
  await claim(mia, 'Pilot', true); assert.deepEqual(await who(), [[lid + 'Pilot'], [mid]]); await claim(mia, null); assert.deepEqual((await who())[1], [])
  // More room in the type also lets people in, and cancelling tells everyone.
  await claim(mia, 'Pilot', true); await boss.req('PUT', w + '/session-types', { types: [{ ...type, slots: [{ name: 'Pilot', count: 2 }, { name: 'Crew', count: 2 }] }], attendance: { on: true, late: 5, least: 50 } }); assert.equal((await who())[0].length, 2)
  assert.equal((await boss.req('GET', w + '/session-setup')).data.attendance.late, 5); assert.equal((await leo.req('GET', w + '/session-setup')).status, 403)
  await boss.req('DELETE', at); assert.ok((await mia.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'session-off')); run('UPDATE session_types SET slots=? WHERE id=?', old, type.id); run("UPDATE workspaces SET attendance=''"); wipe()
})
test('sessions that repeat keep their hour when clocks change, and can be changed from one on', async () => {
  wipe(); run('DELETE FROM session_series'); const { makeSessions } = await import('../server/sessions.ts'), { localDay, localTime } = await import('../server/time.ts'), z = 'Europe/Madrid', type = get('SELECT * FROM session_types WHERE wid=?', w.slice(3))!, DAY = 86400_000, hour = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit' }).format(ms)
  assert.equal(hour(localTime(z, 2026, 2, 29, 18, 0)), '18:00'); assert.equal(hour(localTime(z, 2026, 9, 25, 18, 0)), '18:00'); assert.equal(new Date(localTime(z, 2026, 6, 1, 18, 0)).toISOString(), '2026-07-01T16:00:00.000Z')
  const d = localDay(z, Date.now() + DAY), start = localTime(z, d.y, d.m, d.d, 18, 0), wd = (ms: number) => localDay(z, ms).weekday, body = { typeId: type.id, title: 'Training', start, minutes: 60 }, other = (d.weekday + 2) % 7
  for (const bad of [{ days: [] }, { days: [9] }, { days: [1], every: 9 }, { days: [1], until: '2020-01-01' }]) assert.equal((await boss.req('POST', w + '/sessions', { ...body, repeat: bad })).status, 400, JSON.stringify(bad)); assert.equal(get('SELECT COUNT(*) n FROM sessions')!.n, 0)
  assert.equal((await boss.req('POST', w + '/sessions', { ...body, repeat: { days: [d.weekday, other], every: 1, until: '' }, template: 'My training' })).status, 200)
  const rows = () => all('SELECT * FROM sessions ORDER BY start'); let list = rows(); assert.equal(list.length, 8); assert.ok(list.every((s) => hour(s.start) === '18:00' && [d.weekday, other].includes(wd(s.start)))); assert.equal((await boss.req('GET', w + '/session-setup')).data.templates[0].name, 'My training')
  makeSessions(); assert.equal(rows().length, 8); await boss.req('DELETE', `${w}/sessions/${list[1].id}`); makeSessions(); assert.equal(rows().length, 7, 'a deleted one does not come back'); makeSessions(Date.now() + 7 * DAY); assert.equal(rows().length, 9)
  // One on its own, then all from the third on: another hour, and only one of the days.
  list = rows(); await boss.req('PUT', `${w}/sessions/${list[1].id}`, { ...body, title: 'Special', start: list[1].start }); const third = list[2], at = third.start + 90 * 60_000
  assert.equal((await boss.req('PUT', `${w}/sessions/${third.id}?scope=next`, { ...body, start: third.start + DAY })).status, 400)
  await leo.req('POST', `${w}/sessions/${third.id}/claim`, { slot: JSON.parse(type.slots)[0].name }); assert.equal((await boss.req('PUT', `${w}/sessions/${third.id}?scope=next`, { ...body, title: 'New', start: at, repeat: { days: [wd(third.start)], every: 1, until: '' } })).status, 200)
  const after = rows(); assert.equal(after.find((s) => s.id === third.id)!.start, at); assert.equal(get('SELECT COUNT(*) n FROM claims WHERE session_id=?', third.id)!.n, 1, 'spots are kept'); assert.ok(after.filter((s) => s.title === 'New').every((s) => wd(s.start) === wd(third.start) && hour(s.start) === '19:30')); assert.equal(after.filter((s) => s.title === 'Special').length, 1); assert.ok((await leo.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'session-moved'))
  // Adding a day fills it in without bringing back the ones deleted by hand.
  const count = after.length; await boss.req('PUT', `${w}/sessions/${third.id}?scope=next`, { ...body, title: 'New', start: at, repeat: { days: [0, 1, 2, 3, 4, 5, 6], every: 1, until: '' } }); assert.ok(rows().length > count + 10); assert.equal(new Set(rows().map((s) => localDay(z, s.start).iso)).size, rows().length)
  assert.equal((await leo.req('DELETE', `${w}/sessions/${third.id}?scope=next`)).status, 403); await boss.req('DELETE', `${w}/sessions/${third.id}?scope=next`); assert.equal(rows().length, 2); assert.equal(get('SELECT COUNT(*) n FROM session_series')!.n, 0)
  // Every other week.
  run('DELETE FROM sessions'); await boss.req('POST', w + '/sessions', { ...body, repeat: { days: [d.weekday], every: 2, until: '' } }); assert.equal(rows().length, 2); assert.equal(Math.round((rows()[1].start - rows()[0].start) / DAY), 14); run('DELETE FROM session_series'); run('DELETE FROM session_templates'); wipe()
})
test('cases: private, and anonymous for real', async () => {
  wipe(); run('DELETE FROM cases'); const wid = w.slice(3), perms = get("SELECT perms FROM roles WHERE wid=? AND id='3'", wid)!.perms, mid = (await mia.req('GET', w)).data.me.id, lid = (await leo.req('GET', w)).data.me.id
  run("UPDATE roles SET perms=? WHERE wid=? AND id='3'", JSON.stringify([...JSON.parse(perms), 'cases.manage']), wid); const manager = (await mia.req('GET', w)).data.me.perms.includes('cases.manage') ? mia : leo, plain = manager === mia ? leo : mia, pid = plain === leo ? lid : mid, hid = manager === mia ? mid : lid
  const send = (b: Browser, x = {}) => b.req('POST', w + '/cases', { kind: 'complaint', title: 'Something', body: 'It happened', ...x }), list = async (b: Browser) => (await b.req('GET', w + '/cases')).data
  // About a manager: that manager never knows.
  const a = (await send(plain, { aboutId: hid, anonymous: true })).data.id; assert.ok(a); assert.equal((await list(manager)).length, 0); assert.equal((await manager.req('GET', `${w}/cases/${a}`)).status, 404); assert.equal((await manager.req('POST', `${w}/cases/${a}`, { body: 'x' })).status, 404); assert.ok(!(await manager.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'case-new'))
  const seen = (await boss.req('GET', `${w}/cases/${a}`)).data; assert.equal(seen.author, null); assert.equal(seen.mine, false); assert.ok(seen.posts.every((p: any) => p.person === null)); assert.ok(!JSON.stringify(seen).includes(plain === leo ? '"leo"' : '"mia"') || seen.readers.some((p: any) => p.id === pid))
  const row = { ...get('SELECT * FROM cases WHERE id=?', a)! }; assert.equal(row.user_id, null); assert.ok(!Object.values(row).includes(pid)); assert.equal(get('SELECT user_id u FROM case_posts WHERE case_id=?', a)!.u, null); assert.equal((await list(plain))[0].mine, true)
  await boss.req('POST', `${w}/cases/${a}`, { body: 'Thanks' }); await boss.req('POST', `${w}/cases/${a}`, { body: 'secret note', inside: true }); const mineNow = (await plain.req('GET', `${w}/cases/${a}`)).data; assert.equal(mineNow.status, 'answered'); assert.deepEqual(mineNow.posts.map((p: any) => p.body), ['It happened', 'Thanks']); assert.equal(mineNow.assignee.id, 10)
  const told = (await plain.req('GET', w + '/notifications')).data.find((x: any) => x.kind === 'case-anon'); assert.ok(told); assert.ok(!JSON.stringify(told).includes(a))
  // Whoever writes back does it without a name too.
  await plain.req('POST', `${w}/cases/${a}`, { body: 'More', inside: true }); const back = (await boss.req('GET', `${w}/cases/${a}`)).data; assert.equal(back.status, 'open'); assert.equal(back.posts.at(-1).person, null); assert.equal(back.posts.at(-1).inside, false)
  assert.equal((await plain.req('PATCH', `${w}/cases/${a}`, { assigneeId: 10 })).status, 403); assert.equal((await boss.req('PATCH', `${w}/cases/${a}`, { assigneeId: hid })).status, 403)
  // With a name, the others attend to it. Nobody attends to their own.
  const q = (await send(plain, { kind: 'question' })).data.id; assert.equal((await list(manager)).find((x: any) => x.id === q).canAttend, true); assert.equal((await manager.req('GET', `${w}/cases/${q}`)).data.author.id, pid); assert.equal((await send(plain, { kind: 'question', anonymous: true })).status, 400); assert.equal((await send(plain, { kind: 'player' })).status, 400); assert.equal((await send(plain, { aboutId: pid })).status, 404)
  await manager.req('PATCH', `${w}/cases/${q}`, { status: 'closed' }); assert.ok((await plain.req('GET', w + '/notifications')).data.some((x: any) => x.kind === 'case-closed')); await plain.req('POST', `${w}/cases/${q}`, { body: 'One more thing' }); assert.equal((await list(plain)).find((x: any) => x.id === q).status, 'open')
  assert.equal((await manager.req('DELETE', `${w}/cases/${q}`)).status, 403)
  // Seeing the dashboard as someone else never shows theirs.
  const as = { 'x-view-as': 'u:' + pid }; assert.deepEqual((await boss.req('GET', w + '/cases', undefined, as)).data, []); assert.equal((await boss.req('GET', `${w}/cases/${a}`, undefined, as)).status, 403)
  // Only for one rank, and when nobody could read it, it says so.
  const kinds = (await boss.req('GET', w + '/cases/kinds')).data; assert.equal((await manager.req('GET', w + '/cases/kinds')).status, 403); await boss.req('PUT', w + '/cases/kinds', { kinds: kinds.map((k: any) => ({ ...k, readers: ['u:10'] })) }); assert.equal((await list(manager)).filter((x: any) => x.canAttend).length, 0)
  run("UPDATE roles SET perms=? WHERE wid=? AND id='3'", perms, wid); assert.equal((await send(boss)).status, 400, 'nobody else can attend to it'); assert.equal((await send(plain, { aboutId: 10 })).status, 400)
  assert.equal((await boss.req('DELETE', `${w}/cases/${a}`)).status, 200); assert.equal(get('SELECT COUNT(*) n FROM case_posts WHERE case_id=?', a)!.n, 0); run("UPDATE workspaces SET cases=''"); run('DELETE FROM cases'); wipe()
})
test('time in the game: every stay, by period, a page at a time', async () => {
  wipe(); const wid = w.slice(3), lid = (await leo.req('GET', w)).data.me.id, now = Date.now(), M = 60_000, H = 60 * M, D = 24 * H
  run('DELETE FROM activity'); run('DELETE FROM stays')
  // In pairs that start at the same moment: ten minutes inside, of which seven count.
  for (let i = 0; i < 60; i++) { const s = now - 40 * D - (i >> 1) * H, id = 'p' + String(i).padStart(2, '0'); run('INSERT INTO stays(id,wid,user_id,start,end,job) VALUES(?,?,?,?,?,?)', id, wid, lid, s, s + 10 * M, id); run('INSERT INTO activity(id,wid,user_id,start,end,job) VALUES(?,?,?,?,?,?)', id, wid, lid, s, s + 7 * M, id) }
  run("INSERT INTO activity(id,wid,user_id,start,end,job) VALUES('hand',?,?,?,?,'manual')", wid, lid, now - 41 * D, now - 41 * D + 90 * M)
  const read = (b: Browser, q = 'span=all') => b.req('GET', `${w}/staff/${lid}/stays?${q}`), one = (await read(leo)).data
  assert.deepEqual([one.inGame, one.counts, one.times, one.list.length, one.list[0].counts], [600, 510, 60, 50, 7])
  const two = (await read(leo, 'span=all&before=' + one.next)).data; assert.equal(two.next, ''); assert.equal(new Set([...one.list, ...two.list].map((x: any) => x.id)).size, 61, 'nothing is lost or repeated between pages'); assert.equal([...one.list, ...two.list].filter((x: any) => x.byHand).length, 1)
  assert.equal((await read(leo, 'span=week')).data.times, 0); assert.equal((await read(leo, 'span=x')).status, 400)
  assert.equal((await leo.req('GET', `${w}/staff/10/stays`)).status, 403, 'only your own'); assert.equal((await read(boss)).status, 200); run('DELETE FROM activity'); run('DELETE FROM stays')
})
test('your day: only what concerns you', async () => {
  wipe(); run('DELETE FROM cases'); run('DELETE FROM notices'); const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10)
  const today = async (b: Browser) => (await b.req('GET', w + '/today')).data; await leo.req('POST', w + '/cases', { kind: 'question', title: 'Help', body: 'Please' }); await leo.req('POST', w + '/notices', { start: day(2), end: day(4), reason: 'x' })
  const mine = await today(boss), his = await today(leo); assert.ok(mine.items.some((x: any) => x.kind === 'cases' && x.who === 'Help')); assert.equal(mine.counts.cases, 1); assert.equal(mine.counts.notices, 1); assert.ok(!his.items.some((x: any) => ['cases', 'notices'].includes(x.kind)))
  run('DELETE FROM cases'); run('DELETE FROM notices'); wipe()
})
