// The company's own database. The tests that need a real one run when these are set (CI does):
//   TEST_POSTGRES=postgresql://user:pass@localhost:5432/db?sslmode=disable   TEST_MONGODB=mongodb://user:pass@localhost:27017/?tls=false
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIR = mkdtempSync(join(tmpdir(), 'baseplate-'))
Object.assign(process.env, { NODE_ENV: 'test', DATA_DIR: DIR, DEMO: '1', DEMO_HOME: join(DIR, 'none'), PUBLIC_URL: 'http://dash.test', DATABASE_HOSTS: 'any' })
const { app } = await import('../server/index.ts')
const { all, db, get, run } = await import('../server/db.ts')
const { flush, LOCAL, NAMES, rules, stopStorage } = await import('../server/storage.ts')
const { explain, open, parse } = await import('../server/remote.ts')
const { seed } = await import('../server/demo.ts')
const req = async (method: string, path: string, body?: unknown) => {
  const form = body instanceof FormData, r = await app.request('http://dash.test/api' + path, { method, headers: { origin: 'http://dash.test', ...(form ? {} : { 'content-type': 'application/json' }) }, body: form ? body : body === undefined ? undefined : JSON.stringify(body) })
  return { status: r.status, data: await r.json().catch(() => null) as any }
}
before(() => seed())
after(() => stopStorage())

test('every table is either saved in the company database or known to be local', () => {
  assert.deepEqual(all("SELECT name FROM main.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map((r) => r.name).filter((n) => !NAMES.includes(n) && !LOCAL.includes(n)), [])
})
test('connection strings: what people paste', () => {
  const s = parse(' postgresql://postgres.abc:p@ss/w#rd@aws-0-eu-west-1.pooler.supabase.com:5432/postgres ')
  assert.deepEqual([s.kind, s.user, s.pass, s.host, s.db], ['supabase', 'postgres.abc', 'p@ss/w#rd', 'aws-0-eu-west-1.pooler.supabase.com:5432', 'postgres'])
  const m = parse('mongodb+srv://dani:a%40b@cluster0.x1.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0')
  assert.deepEqual([m.kind, m.pass, m.srv, m.db], ['mongodb', 'a@b', true, ''])
  for (const bad of ['sb_secret_123', 'https://abc.supabase.co', 'postgresql://postgres:[YOUR-PASSWORD]@db.abc.supabase.co:5432/postgres', 'mongodb+srv://u:<db_password>@c.mongodb.net/', 'mysql://a:b@c/d', 'postgresql://host/db']) assert.throws(() => parse(bad), bad)
  const told = explain(new Error('no route to postgresql://postgres.abc:p@ss/w#rd@aws'), s)
  assert.ok(!told.includes('p@ss'), told)
})
test('without a database nothing can be changed, only read', async () => {
  rules.required = true
  assert.equal((await req('GET', '/w/demo')).data.storage.kind, null)
  assert.equal((await req('PATCH', '/w/demo', { name: 'Nope' })).status, 403)
  assert.equal((await req('PUT', '/w/demo/storage', { url: 'postgresql://a:b@127.0.0.1:1/x?sslmode=disable' })).status, 502, 'a database that does not answer is not accepted')
  assert.equal((await req('PATCH', '/w/demo', { name: 'Nope' })).status, 403)
})

for (const [kind, url] of [['supabase', process.env.TEST_POSTGRES], ['mongodb', process.env.TEST_MONGODB]] as const) test(`${kind}: everything is saved, follows the changes, and comes back in another server`, { skip: !url }, async () => {
  const wid = 'demo', remote = await open(parse(url!), NAMES)
  await remote.setup()
  for (const x of [...NAMES, 'files']) await remote.drop(x, wid, await remote.ids(x, wid))
  const same = async (note: string) => {
    for (const x of NAMES.filter((n) => n !== 'users')) {
      const { n } = get(`SELECT count(*) n FROM ${x}`)!
      assert.equal((await remote.ids(x, wid)).length, n, `${note}: ${x}`)
    }
  }
  const connect = await req('PUT', `/w/${wid}/storage`, { url })
  assert.equal(connect.status, 200, JSON.stringify(connect.data)); assert.equal(connect.data.kind, kind)
  await flush(); await flush(); await same('first copy')
  assert.equal((await remote.ids('users', wid)).length, 16)

  // The address is encrypted here, and neither it nor any other secret travels.
  const secret = parse(url!).pass, stored = get('SELECT url FROM databases')!.url as string
  assert.ok(!stored.includes(secret) && !Buffer.from(stored, 'base64').toString('latin1').includes(secret))
  assert.ok(!JSON.stringify((await req('GET', `/w/${wid}/storage`)).data).includes(secret))
  await req('PUT', `/w/${wid}/integrations`, { robloxKey: 'very-secret-key' })

  // Changes, a picture and odd characters.
  const file = new FormData(); file.append('file', new File([Buffer.from('89504e470d0a1a0a0000000000000000', 'hex')], 'a.png'))
  const pic = (await req('POST', `/w/${wid}/upload`, file)).data
  assert.equal((await req('POST', `/w/${wid}/posts`, { body: 'Hola 🛫 "quotes" \u0000 \ud83d end', image: pic.url })).status, 200)
  const old = get('SELECT id FROM posts ORDER BY at LIMIT 1')!.id
  assert.equal((await req('DELETE', `/w/${wid}/posts/${old}`)).status, 200)
  assert.equal((await req('PATCH', `/w/${wid}`, { name: 'Renamed' })).status, 200)
  await flush(); await flush(); await same('after changes')
  const saved = await remote.read('workspaces', wid)
  assert.equal(saved[0].data.name, 'Renamed'); assert.ok(!('secrets' in saved[0].data))
  assert.ok((await remote.ids('files', wid)).includes(pic.url.split('/').pop()))
  assert.equal((await req('GET', `/w/${wid}/storage`)).data.pending, 0)

  // Deleting something takes its children with it, there too.
  run("DELETE FROM forms WHERE id=(SELECT id FROM forms LIMIT 1)"); run('DELETE FROM sessions WHERE id=(SELECT session_id FROM claims LIMIT 1)')
  await flush(); await same('after deleting parents')

  // Another server: the company is gone from here and comes back from its database.
  const dump = () => Object.fromEntries(NAMES.filter((n) => !['users', 'audit', 'databases'].includes(n)).map((x) => [x, all(`SELECT * FROM ${x}`).map((r) => { const { id, secrets, synced_at, ...rest } = r; return JSON.stringify(['page_versions', 'notifications'].includes(x) ? rest : { ...rest, id }) }).sort()]))
  const was = dump(), name = pic.url.split('/').pop()
  run('DELETE FROM workspaces WHERE id=?', wid); run('DELETE FROM users WHERE id>1'); rmSync(join(DIR, 'uploads', name)); await flush()
  assert.equal(get('SELECT count(*) n FROM posts')!.n, 0)
  assert.ok((await remote.ids('posts', wid)).length > 0, 'deleting the company here does not touch its database')
  const seen = (await req('POST', '/restore/look', { url })).data.find((x: any) => x.id === wid)
  assert.deepEqual([seen.name, seen.here], ['Renamed', false])
  const back = await req('POST', '/restore', { url, id: wid })
  assert.equal(back.status, 200, JSON.stringify(back.data))
  const now = dump()
  for (const x of Object.keys(was)) assert.deepEqual(now[x], was[x].map((r) => (kind === 'supabase' ? r.replaceAll('\\u0000', '').replaceAll('\\ud83d', '\ufffd') : r)).sort(), x)
  assert.ok(existsSync(join(DIR, 'uploads', name))); assert.equal(readFileSync(join(DIR, 'uploads', name)).length, 16)
  await flush(); await flush(); await same('after coming back')
  assert.equal((await req('POST', '/restore', { url, id: wid })).status, 409)

  // Someone else's rows can't sneak into another company.
  const { url: sealed } = get('SELECT url FROM databases')!
  run("INSERT INTO workspaces(id,name,group_id,language,timezone,theme,owner_id,created_at) VALUES('other','Other','1','en','UTC','{}',1,0)"); run("INSERT INTO collections(id,wid,name,fields,voting) VALUES('theirs','other','x','[]',0)")
  await remote.put('workspaces', 'evil', [{ id: 'evil', data: { id: 'evil', name: 'Evil', group_id: '1', language: 'en', timezone: 'UTC', theme: '{}', created_at: 0 } }]); await remote.put('records', 'evil', [{ id: 'r', data: { id: 'r', collection_id: 'theirs', data: '{}', user_id: 1, at: 0 } }])
  assert.equal((await req('POST', '/restore', { url, id: 'evil' })).status, 400); assert.equal(get("SELECT count(*) n FROM workspaces WHERE id='evil'")!.n, 0)
  await remote.drop('workspaces', 'evil', ['evil']); await remote.drop('records', 'evil', ['r']); run("DELETE FROM workspaces WHERE id='other'")

  // When the database stops answering, work goes on and nothing is lost.
  const { seal } = await import('../server/db.ts')
  await stopStorage(); run('UPDATE databases SET url=?', seal(kind === 'supabase' ? 'postgresql://a:zzz@127.0.0.1:1/x?sslmode=disable' : 'mongodb://a:zzz@127.0.0.1:1/?tls=false'))
  assert.equal((await req('PATCH', `/w/${wid}`, { name: 'While down' })).status, 200)
  await flush()
  const down = (await req('GET', `/w/${wid}/storage`)).data
  assert.ok(down.error && down.pending > 0 && !JSON.stringify(down).includes('zzz'), JSON.stringify(down))
  run('UPDATE databases SET url=?', sealed)
  assert.equal((await req('PUT', `/w/${wid}/storage`, { url })).status, 200); await flush(); await flush()
  assert.equal((await remote.read('workspaces', wid))[0].data.name, 'While down'); await same('after coming back online')
  await remote.close()
})
