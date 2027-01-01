// The company that `npm run demo` shows. It is made once with `npm run demo:new` and saved in the `demo` folder of the
// project, so everyone who downloads it tries that one. Without that folder, demo.ts makes one up.
import { Hono } from 'hono'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { all, DATA_DIR, db, DEMO_HOME, get, NEW_DEMO, newId, run, tx, UPLOAD_DIR } from './db.ts'
import { readRoles } from './access.ts'
import { examples } from './demo.ts'
import { changed } from './live.ts'
import { makeSessions } from './sessions.ts'
import { fail, safeUrl, str } from './input.ts'
import { period } from './time.ts'
import type { Ctx, Env } from './workspace.ts'

const HOUR = 3600_000, DAY = 24 * HOUR
export const demo = new Hono()
demo.post('/save', (c) => {
  if (!NEW_DEMO) fail('Not found.', 404)
  if (!get('SELECT 1 FROM workspaces')) fail('Create the company first.')
  if (get('SELECT 1 FROM workspaces WHERE setup_step IS NOT NULL')) fail('Finish creating the company first.', 409)
  const file = join(DEMO_HOME, 'company.db'), fresh = file + '.new', pictures = join(DEMO_HOME, 'uploads')
  mkdirSync(DEMO_HOME, { recursive: true }); rmSync(fresh, { force: true })
  db.exec(`VACUUM INTO '${fresh.replaceAll("'", "''")}'`)
  const copy = new DatabaseSync(fresh)
  // Everyone will be able to read this file, so nothing private goes in it.
  copy.exec("PRAGMA journal_mode=DELETE; DELETE FROM auth_sessions; DELETE FROM databases; DELETE FROM outbox; DELETE FROM synced; DELETE FROM audit; UPDATE workspaces SET secrets='{}', ingest_hash=NULL; VACUUM")
  // Nor anyone who was taken out of the company, unless something in it still mentions them.
  copy.exec('PRAGMA foreign_keys=ON')
  for (const { id } of copy.prepare('SELECT id FROM users WHERE id NOT IN (SELECT user_id FROM members)').all()) try { copy.prepare('DELETE FROM users WHERE id=?').run(id) } catch { /* They host a session, wrote a post… */ }
  copy.exec('VACUUM')
  const names = new Set([...JSON.stringify(all('SELECT * FROM workspaces').concat(...['users', 'pages', 'media', 'posts', 'docs', 'doc_versions', 'doc_folders', 'courses', 'forms', 'person_info', 'records', 'sessions'].map((t) => all(`SELECT * FROM ${t}`)))).matchAll(/\/uploads\/([a-f0-9]{24}\.\w{3,5})/g)].map((m) => m[1]))
  copy.close()
  rmSync(pictures, { recursive: true, force: true })
  if (names.size) mkdirSync(pictures)
  for (const n of names) if (existsSync(join(UPLOAD_DIR, n))) copyFileSync(join(UPLOAD_DIR, n), join(pictures, n))
  rmSync(file, { force: true }); copyFileSync(fresh, file); rmSync(fresh)
  writeFileSync(join(DEMO_HOME, 'day'), String(Math.floor(Date.now() / DAY)))
  return c.json({ ok: true })
})
/** Posts, documents, tasks… wherever the company being made has nothing yet. */
demo.post('/fill', async (c) => {
  if (!NEW_DEMO) fail('Not found.', 404)
  const w = get('SELECT * FROM workspaces WHERE id=? AND setup_step IS NULL', String((await c.req.json().catch(() => ({}))).id ?? '')) ?? fail('Finish creating the company first.', 409)
  const n = tx(() => examples(w.id))
  makeSessions()
  changed(w.id, '*')
  return c.json({ n })
})

/** Moves everything forward the days that have passed, so the made-up company always looks like it is being used today. */
export function freshen(now = Date.now()) {
  const file = join(DATA_DIR, 'demo-day'), today = Math.floor(now / DAY)
  const was = existsSync(file) ? Number(readFileSync(file, 'utf8')) : Math.floor((get('SELECT MAX(end) at FROM activity')?.at ?? now) / DAY), days = today - was
  if (days > 0) tx(() => {
    for (const { name } of all("SELECT name FROM main.sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")) if (!['auth_sessions', 'databases', 'outbox', 'synced'].includes(name)) {
      const set = all(`PRAGMA table_info(${name})`).flatMap(({ name: x, type }) => type === 'INTEGER' ? [`"${x}"=CASE WHEN "${x}" BETWEEN 1500000000000 AND 2500000000000 THEN "${x}"+${days * DAY} ELSE "${x}" END`]
        : type === 'TEXT' ? [`"${x}"=CASE WHEN "${x}" GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]' THEN date("${x}",'+${days} days') ELSE "${x}" END`] : [])
      if (set.length) run(`UPDATE ${name} SET ${set.join(',')}`)
    }
    // What was marked by hand belongs to a whole week or month, so it goes to the beginning of the one it falls in.
    for (const m of all('SELECT m.rowid r, m.start, q.period, w.timezone z FROM quota_marks m JOIN quotas q ON q.id=m.quota_id JOIN workspaces w ON w.id=q.wid ORDER BY m.start DESC')) run('UPDATE OR REPLACE quota_marks SET start=? WHERE rowid=?', period(m.z, m.period, m.start + 12 * HOUR)[0], m.r)
    run('DELETE FROM outbox')
  })
  if (days || !existsSync(file)) writeFileSync(file, String(today))
  return days
}

/** The made-up people of the demo: only while it is being made. A real team always comes from Roblox. */
export function demoPeople(ws: Hono<Env>) {
  const input = (c: Ctx, v: any, id = 0) => {
    const w = c.get('w'), name = str(v.name, 'Name', 40), username = str(v.username || name.normalize('NFD').replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'demo', 'Username', 20).replace(/^@/, ''), avatar = safeUrl(v.avatar), role = readRoles(w.id).find((r) => r.id === v.roleId)
    if (!/^\w+$/.test(username)) fail('A username only has letters, numbers and _.')
    if (get('SELECT 1 FROM users WHERE username=? COLLATE NOCASE AND id<>?', username, id)) fail('There is already someone with that username.', 409)
    if (id !== 1 && (!role || role.rank >= 255 || !role.perms.some((p) => p === 'access' || p === 'admin'))) fail('Choose a rank that can enter.')
    return { name, username, avatar, role: role?.id ?? '' }
  }
  const one = (c: Ctx) => { const id = Number(c.req.param('id')); return get('SELECT 1 FROM members WHERE wid=? AND user_id=?', c.get('w').id, id) ? id : fail('That person is not in the team.', 404) }
  ws.use('/demo-people/*', async (_, next) => { if (!NEW_DEMO) fail('Not found.', 404); await next() })
  ws.post('/demo-people', async (c) => {
    if (!NEW_DEMO) fail('Not found.', 404)
    const w = c.get('w'), v = await c.req.json(), p = input(c, v)
    if (get('SELECT COUNT(*) n FROM members WHERE wid=?', w.id)!.n >= 100) fail('There are too many people for a demo.')
    const id = get('SELECT MAX(id) n FROM users')!.n + 1, now = Date.now()
    tx(() => {
      run('INSERT INTO users(id,username,display_name,avatar) VALUES(?,?,?,?)', id, p.username, p.name, p.avatar)
      run('INSERT INTO members VALUES(?,?,?)', w.id, id, JSON.stringify([p.role])); run('INSERT INTO staff_seen(wid,user_id,at) VALUES(?,?,0)', w.id, id)
      if (v.plays) for (let d = 0; d < 16; d++) if ((id * 7 + d * 5) % 4) { const s = now - d * DAY - ((id % 5) + 2) * HOUR; for (const table of ['activity', 'stays']) run(`INSERT INTO ${table}(id,wid,user_id,start,end,job) VALUES(?,?,?,?,?,?)`, newId(), w.id, id, s, s + (15 + ((id * 13 + d * 29) % 70)) * 60_000, 'demo') }
    })
    return c.json({ id })
  })
  ws.put('/demo-people/:id', async (c) => {
    const id = one(c), p = input(c, await c.req.json(), id)
    run('UPDATE users SET display_name=?, username=?, avatar=? WHERE id=?', p.name, p.username, p.avatar, id)
    if (id !== 1) run('UPDATE members SET roles=? WHERE wid=? AND user_id=?', JSON.stringify([p.role]), c.get('w').id, id)
    return c.json({ id })
  })
  ws.delete('/demo-people/:id', (c) => {
    const id = one(c), wid = c.get('w').id
    if (id === 1) fail('The owner has to stay. You can change their name.')
    // What they wrote stays, as when someone leaves a real group.
    tx(() => { for (const t of ['members', 'activity', 'stays', 'staff_seen', 'person_info', 'person_rules', 'notices', 'sanctions', 'proposals']) run(`DELETE FROM ${t} WHERE wid=? AND user_id=?`, wid, id); run('DELETE FROM claims WHERE user_id=? AND session_id IN (SELECT id FROM sessions WHERE wid=?)', id, wid); run('DELETE FROM sessions WHERE host_id=? AND wid=? AND start>?', id, wid, Date.now()) })
    return c.json({ ok: true })
  })
}
