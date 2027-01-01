import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = (n: string) => mkdtempSync(join(tmpdir(), `baseplate-${n}-`)), HOME = dir('home'), DIR = dir('new')
Object.assign(process.env, { NODE_ENV: 'test', DATA_DIR: DIR, DEMO_HOME: HOME, PUBLIC_URL: 'http://demo.test', DEMO: 'new' })
const { app } = await import('../server/index.ts'), { seed } = await import('../server/demo.ts'), { get, run, seal } = await import('../server/db.ts'), { freshen } = await import('../server/company.ts')
seed()
const req = async (method: string, path: string, body?: unknown) => { const form = body instanceof FormData, r = await app.request('http://demo.test/api' + path, { method, headers: { origin: 'http://demo.test', ...(!form && { 'content-type': 'application/json' }) }, body: form ? body : body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => null) as any } }

test('whoever makes the demo creates the company, and whoever downloads it gets that one', async () => {
  assert.equal((await req('GET', '/boot')).data.newDemo, true); assert.equal((await req('POST', '/demo/save')).status, 400)
  const id = (await req('POST', '/workspaces', { name: 'Dani Air', owner: 'Dani', groupId: '1234567', language: 'en', timezone: 'Europe/Madrid' })).data.id, w = '/w/' + id
  assert.equal((await req('POST', '/demo/save')).status, 409, 'not in the middle of the wizard'); assert.equal((await req('PATCH', w, { setupStep: null })).status, 200)
  const people = (await req('GET', w + '/people')).data; assert.equal(people.length, 16); assert.ok(people.some((p: any) => p.displayName === 'Dani')); assert.ok((await req('GET', w + '/stat/minutes')).data.value > 0)
  // The team can be changed while it is being made.
  const role = (await req('GET', w)).data.roles.find((r: any) => r.name === 'Staff').id, one = { name: 'Nerea Ñu', roleId: role, avatar: '', plays: true }, made = await req('POST', w + '/demo-people', one); assert.equal(made.status, 200, JSON.stringify(made.data))
  const find = async (x = made.data.id) => (await req('GET', w + '/staff')).data.find((p: any) => p.id === x); assert.deepEqual([(await find()).username, (await find()).role], ['nereanu', 'Staff']); assert.ok((await find()).minutes > 0)
  assert.equal((await req('POST', w + '/demo-people', one)).status, 409); assert.equal((await req('POST', w + '/demo-people', { ...one, username: 'x y' })).status, 400); assert.equal((await req('POST', w + '/demo-people', { ...one, username: 'boss2', roleId: '1005' })).status, 400, 'only one owner'); assert.equal((await req('PUT', w + '/demo-people/999', one)).status, 404)
  assert.equal((await req('PUT', `${w}/demo-people/${made.data.id}`, { ...one, name: 'Nerea', username: 'nerea', avatar: 'javascript:x' })).status, 200); assert.deepEqual([(await find()).displayName, (await find()).avatar], ['Nerea', ''])
  assert.equal((await req('PUT', w + '/demo-people/1', { name: 'Dani', username: 'dani' })).status, 200); assert.equal((await find(1)).role, 'Owner'); assert.equal((await req('DELETE', w + '/demo-people/1')).status, 400); assert.equal((await req('DELETE', w + '/demo-people/2')).status, 200); assert.equal(await find(2), undefined)
  // Examples only where there is nothing.
  await req('POST', w + '/tasks', { title: 'My own', people: [1] }); assert.equal((await req('POST', '/demo/fill', { id: 'nope' })).status, 409); const filled = await req('POST', '/demo/fill', { id }); assert.equal(filled.status, 200, JSON.stringify(filled.data)); assert.ok(filled.data.n >= 6)
  assert.equal(get('SELECT COUNT(*) n FROM tasks')!.n, 1); for (const t of ['posts', 'courses', 'docs', 'cases', 'notices', 'quotas']) assert.ok(get(`SELECT 1 FROM ${t} WHERE wid=?`, id), t); assert.equal((await req('POST', '/demo/fill', { id })).data.n, 0); for (const p of ['courses', 'cases', 'today', 'staff/1/stays']) assert.equal((await req('GET', `${w}/${p}`)).status, 200, p)
  const file = new FormData(); file.append('file', new File([Buffer.from('89504e470d0a1a0a0000000000000000', 'hex')], 'a.png')); const pic = (await req('POST', w + '/upload', file)).data.url
  await req('POST', w + '/posts', { body: 'Hello', image: pic }); run('UPDATE workspaces SET secrets=?', JSON.stringify({ robloxKey: seal('private') }))
  run("INSERT INTO users(id,username,display_name) VALUES(987654,'gone','Gone')")
  assert.equal((await req('POST', '/demo/save')).status, 200); assert.deepEqual(readdirSync(HOME).sort(), ['company.db', 'day', 'uploads']); assert.deepEqual(readdirSync(join(HOME, 'uploads')), [pic.split('/').pop()])
  const saved = new DatabaseSync(join(HOME, 'company.db')); assert.equal(saved.prepare('SELECT COUNT(*) n FROM users WHERE id=987654').get()!.n, 0, 'people who are no longer there are not shared'); run('DELETE FROM users WHERE id=987654'); assert.deepEqual({ ...saved.prepare('SELECT name, secrets FROM workspaces').get() }, { name: 'Dani Air', secrets: '{}' }); saved.close(); run("UPDATE workspaces SET secrets='{}'")
  // Another computer, ten days later.
  writeFileSync(join(HOME, 'day'), String(Math.floor(Date.now() / 86400_000) - 10)); const other = dir('other')
  const said = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `const { app } = await import('./server/index.ts'); (await import('./server/demo.ts')).seed(); const n = (await import('./server/company.ts')).freshen(); const at = (await import('./server/db.ts')).get("SELECT at FROM posts WHERE body='Hello'").at; const b = await (await app.request('http://demo.test/api/boot')).json(); const s = await app.request('http://demo.test/api/demo/save', { method: 'POST', headers: { origin: 'http://demo.test' } }); console.log(JSON.stringify([n, Math.round((at - Date.now()) / 86400000), b.workspaces.map((x) => x.name), b.user.displayName, b.newDemo, s.status]))`], { env: { ...process.env, DEMO: '1', DATA_DIR: other }, encoding: 'utf8' })
  assert.deepEqual(JSON.parse(said.trim().split('\n').at(-1)!), [10, 10, ['Dani Air'], 'Dani', false, 404]); assert.ok(existsSync(join(other, 'uploads', pic.split('/').pop())))
})
test('the made-up company does not get old', () => {
  const D = 86400_000, post = get('SELECT id, at FROM posts LIMIT 1')!; freshen(); assert.equal(freshen(), 0, 'once a day'); writeFileSync(join(DIR, 'demo-day'), String(Math.floor(Date.now() / D) - 3)); assert.equal(freshen(), 3); assert.equal(get('SELECT at FROM posts WHERE id=?', post.id)!.at, post.at + 3 * D)
  assert.equal(get('SELECT COUNT(*) n FROM users')!.n, 17); assert.equal(freshen(), 0)
})

test('the demo always opens the last company that was saved, and sets aside what was there', () => {
  const home = mkdtempSync(join(tmpdir(), 'bp-home-')), data = mkdtempSync(join(tmpdir(), 'bp-data-'))
  const save = (name: string) => { rmSync(join(home, 'company.db'), { force: true }); const d = new DatabaseSync(join(home, 'company.db')); d.exec(`CREATE TABLE saved(name TEXT); INSERT INTO saved VALUES('${name}')`); d.close(); writeFileSync(join(home, 'day'), '20000') }
  // Only the first lines of db.ts matter here: it stops when it tries to update a database that is not a real one.
  const open = () => { spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', "import(process.argv[1]).catch(() => {})", new URL('../server/db.ts', import.meta.url).href], { env: { ...process.env, DEMO: '1', DEMO_HOME: home, DATA_DIR: data } }); const d = new DatabaseSync(join(data, 'demo.db')); try { return d.prepare('SELECT name FROM saved').get()?.name } finally { d.close() } }
  const old = new DatabaseSync(join(data, 'demo.db')); old.exec("CREATE TABLE saved(name TEXT); INSERT INTO saved VALUES('Harbor Hotel')"); old.close()
  const aside = () => readdirSync(data).filter((x) => x.startsWith('before-'))
  save('Mine'); assert.equal(open(), 'Mine'); assert.equal(aside().length, 1); const was = new DatabaseSync(join(data, aside()[0], 'demo.db')); assert.equal(was.prepare('SELECT name FROM saved').get()!.name, 'Harbor Hotel'); was.close()
  assert.equal(open(), 'Mine'); assert.equal(aside().length, 1, 'opening it again keeps what you have done in it')
})
