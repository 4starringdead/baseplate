// Everything a company does is saved in a database of its own.
// The dashboard works on the local file, which is what makes it fast, and every change goes to the company's database a moment later.
// If that database can't be reached, changes wait in the outbox (which survives restarts) until it answers again.
import type { Hono } from 'hono'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { all, db, DEMO, get, run, seal, tx, unseal, UPLOAD_DIR } from './db.ts'
import { currentUser, limit } from './auth.ts'
import { fail, str } from './input.ts'
import { explain, open, parse, type Remote, type Row, type Target } from './remote.ts'
import { audit, syncSoon, type Env } from './workspace.ts'

/** Companies can't change anything until they have a database. The demo works without one. */
export const rules = { required: !DEMO }

// Every table that belongs to a company, parents first, with its key and how to know whose it is.
// A new table with company data must be added here; there is a test that checks it.
const via = (parent: string, column: string) => `(SELECT p.wid FROM ${parent} p WHERE p.id=r.${column})`
const TABLES: Record<string, { key: string[]; wid: string }> = {
  users: { key: ['id'], wid: 'NULL' },
  workspaces: { key: ['id'], wid: 'r.id' },
  ...Object.fromEntries(['collections', 'pages', 'posts', 'activity', 'stays', 'quotas', 'notices', 'session_types', 'sessions', 'doc_folders', 'docs', 'staff_log', 'audit', 'media', 'teams', 'forms', 'notifications', 'sanctions', 'proposals', 'tasks', 'courses', 'automations', 'session_series', 'session_templates', 'cases'].map((t) => [t, { key: ['id'], wid: 'r.wid' }])),
  roles: { key: ['wid', 'id'], wid: 'r.wid' }, members: { key: ['wid', 'user_id'], wid: 'r.wid' }, person_rules: { key: ['wid', 'user_id'], wid: 'r.wid' }, person_info: { key: ['wid', 'user_id'], wid: 'r.wid' }, outsiders: { key: ['wid', 'user_id'], wid: 'r.wid' }, rank_since: { key: ['wid', 'user_id'], wid: 'r.wid' }, poll_votes: { key: ['wid', 'block_id', 'user_id'], wid: 'r.wid' },
  games: { key: ['wid', 'place'], wid: 'r.wid' },
  records: { key: ['id'], wid: via('collections', 'collection_id') },
  votes: { key: ['record_id', 'user_id'], wid: '(SELECT p.wid FROM records x JOIN collections p ON p.id=x.collection_id WHERE x.id=r.record_id)' },
  quota_marks: { key: ['quota_id', 'user_id', 'start'], wid: via('quotas', 'quota_id') },
  waitlist: { key: ['session_id', 'user_id'], wid: via('sessions', 'session_id') },
  case_posts: { key: ['id'], wid: via('cases', 'case_id') },
  claims: { key: ['session_id', 'user_id'], wid: via('sessions', 'session_id') },
  course_people: { key: ['course_id', 'user_id'], wid: via('courses', 'course_id') },
  automation_runs: { key: ['automation_id', 'user_id', 'key'], wid: via('automations', 'automation_id') },
  doc_versions: { key: ['id'], wid: via('docs', 'doc_id') },
  staff_seen: { key: ['wid', 'user_id'], wid: 'r.wid' },
  signatures: { key: ['doc_id', 'user_id'], wid: via('docs', 'doc_id') },
  page_versions: { key: ['id'], wid: via('pages', 'page_id') },
  reactions: { key: ['post_id', 'user_id', 'emoji'], wid: via('posts', 'post_id') },
  submissions: { key: ['id'], wid: via('forms', 'form_id') },
  submission_notes: { key: ['id'], wid: '(SELECT p.wid FROM submissions x JOIN forms p ON p.id=x.form_id WHERE x.id=r.submission_id)' },
  submission_votes: { key: ['submission_id', 'user_id'], wid: '(SELECT p.wid FROM submissions x JOIN forms p ON p.id=x.form_id WHERE x.id=r.submission_id)' },
}
export const NAMES = Object.keys(TABLES)
/** Tables that stay on this server: who is signed in, the encrypted addresses, and the outbox itself. */
export const LOCAL = ['auth_sessions', 'databases', 'outbox', 'synced']
/** These columns never leave: the first is encrypted with this server's key, the second is about this server. */
const PRIVATE: Record<string, string[]> = { workspaces: ['secrets'], users: ['instance_owner'] }
/** Numbered by this server, so they get a new number when they are recovered in another one. */
const NUMBERED = ['audit', 'notifications', 'page_versions']

const keyOf = (t: string, r: string) => { const k = TABLES[t].key; return k.length > 1 ? `json_array(${k.map((c) => `${r}.${c}`).join(',')})` : `CAST(${r}.${k[0]} AS TEXT)` }
const match = (t: string) => { const k = TABLES[t].key; return k.length > 1 ? k.map((c, i) => `r.${c}=json_extract(?1,'$[${i}]')`).join(' AND ') : `r.${k[0]}=?1` }
for (const t of NAMES) for (const [event, r] of [['INSERT', 'NEW'], ['UPDATE', 'NEW'], ['DELETE', 'OLD']])
  db.exec(`CREATE TEMP TRIGGER out_${t}_${event} AFTER ${event} ON main.${t} BEGIN DELETE FROM outbox WHERE tbl='${t}' AND key=${keyOf(t, r)}; INSERT INTO outbox(tbl,key) VALUES('${t}',${keyOf(t, r)}); END`)

const FILE = /\/uploads\/([a-f0-9]{24}\.\w{3,5})/g, PERSON = /^(user|author|host|owner|reviewer|revoker)_id$/
const targetOf = (wid: string): Target | null => { const d = get('SELECT url FROM databases WHERE wid=?', wid); return d ? parse(unseal(d.url)) : null }
export const connected = (wid: string) => !!get('SELECT 1 FROM databases WHERE wid=?', wid)
export const storageFails = (wid: string) => !!get('SELECT 1 FROM databases WHERE wid=? AND error IS NOT NULL', wid)
export const storageOf = (wid: string) => (get('SELECT kind FROM databases WHERE wid=?', wid)?.kind ?? null) as Target['kind'] | null

// ---------- Connections, kept open while they are being used ----------
const live = new Map<string, { remote: Remote; used: number }>()
async function link(wid: string, t: Target) {
  const now = live.get(wid)
  if (now) { now.used = Date.now(); return now.remote }
  const remote = await open(t, NAMES)
  live.set(wid, { remote, used: Date.now() })
  return remote
}
async function hangUp(wid: string) { const x = live.get(wid); live.delete(wid); await x?.remote.close() }

// ---------- The outbox ----------
type Work = { put: Map<string, Row[]>; drop: Map<string, string[]>; ids: number[] }
const wait = new Map<string, { tries: number; until: number }>()
const add = <T>(m: Map<string, T[]>, k: string, v: T) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]) }
function rowOf(t: string, key: string): { wid: string | null; data: Row['data'] } | null {
  const r = db.prepare(`SELECT r.*, ${TABLES[t].wid} AS _wid FROM ${t} r WHERE ${match(t)}`).get(key) as Record<string, unknown> | undefined
  if (!r) return null
  const { _wid, ...data } = r
  for (const c of PRIVATE[t] ?? []) delete data[c]
  return { wid: _wid as string | null, data }
}

async function send(wid: string, work: Work, t: Target) {
  const remote = await link(wid, t), have = (table: string, id: string) => !!get('SELECT 1 FROM synced WHERE wid=? AND tbl=? AND key=?', wid, table, id)
  const people = new Set<string>(), files = new Set<string>()
  for (const [table, rows] of work.put) for (const r of rows) for (const [k, v] of Object.entries(r.data)) {
    if (PERSON.test(k) && v) people.add(String(v))
    if (typeof v === 'string' && v.includes('/uploads/')) for (const m of v.matchAll(FILE)) files.add(m[1])
  }
  const names = new Set((work.put.get('users') ?? []).map((r) => r.id))
  for (const id of people) if (!names.has(id) && !have('users', id)) { const u = rowOf('users', id); if (u) add<Row>(work.put, 'users', { id, data: u.data }) }
  for (const name of files) {
    const path = join(UPLOAD_DIR, name)
    if (have('files', name) || !existsSync(path)) continue
    await remote.putFile(wid, name, readFileSync(path))
    run('INSERT OR IGNORE INTO synced VALUES(?,?,?)', wid, 'files', name)
  }
  for (const [table, rows] of work.put) for (let i = 0; i < rows.length; i += 100) await remote.put(table, wid, rows.slice(i, i + 100))
  for (const [table, ids] of work.drop) await remote.drop(table, wid, ids)
  tx(() => {
    for (const [table, rows] of work.put) for (const r of rows) run('INSERT OR IGNORE INTO synced VALUES(?,?,?)', wid, table, r.id)
    for (const [table, ids] of work.drop) for (const id of ids) run('DELETE FROM synced WHERE wid=? AND tbl=? AND key=?', wid, table, id)
  })
  if (work.drop.has('media')) {
    const gone = all("SELECT key FROM synced WHERE wid=? AND tbl='files'", wid).map((r) => r.key as string).filter((n) => !existsSync(join(UPLOAD_DIR, n)))
    if (gone.length) { await remote.drop('files', wid, gone); for (const n of gone) run("DELETE FROM synced WHERE wid=? AND tbl='files' AND key=?", wid, n) }
  }
}

let busy: Promise<void> | null = null
/** Sends what is waiting. Calling it while it works waits for that same round. */
export const flush = () => (busy ??= deliver().finally(() => { busy = null }))
async function deliver() {
  let last = 0
  const down = new Set<string>()
  for (;;) {
    const batch = all('SELECT id, tbl, key FROM outbox WHERE id>? ORDER BY id LIMIT 300', last)
    if (!batch.length) break
    last = batch.at(-1)!.id
    const jobs = new Map<string, Work>(), owed = new Map<number, number>()
    for (const o of batch) {
      const row = rowOf(o.tbl, o.key), wids = row?.wid ? [row.wid] : all('SELECT wid FROM synced WHERE tbl=? AND key=?', o.tbl, o.key).map((r) => r.wid as string)
      owed.set(o.id, 0)
      for (const wid of wids) {
        if (!connected(wid)) continue
        const job: Work = jobs.get(wid) ?? { put: new Map(), drop: new Map(), ids: [] }
        jobs.set(wid, job); job.ids.push(o.id); owed.set(o.id, owed.get(o.id)! + 1)
        if (row) add(job.put, o.tbl, { id: o.key, data: row.data }); else add(job.drop, o.tbl, o.key)
      }
    }
    for (const [wid, job] of jobs) {
      const t = targetOf(wid), pause = wait.get(wid)
      if (!t || down.has(wid) || (pause && pause.until > Date.now())) continue
      try {
        await send(wid, job, t)
        for (const id of job.ids) owed.set(id, owed.get(id)! - 1)
        wait.delete(wid)
        run('UPDATE databases SET error=NULL, saved_at=? WHERE wid=?', Date.now(), wid)
      } catch (e) {
        const tries = (pause?.tries ?? 0) + 1, why = explain(e, t)
        down.add(wid); wait.set(wid, { tries, until: Date.now() + Math.min(300_000, 2000 * 2 ** tries) })
        run('UPDATE databases SET error=? WHERE wid=?', why, wid)
        console.error(`The database of ${wid} failed: ${why}`)
        await hangUp(wid)
      }
    }
    // Something that changed again meanwhile has a new number, so it is still waiting.
    tx(() => { for (const [id, n] of owed) if (!n) run('DELETE FROM outbox WHERE id=?', id) })
  }
  for (const [wid, x] of live) if (Date.now() - x.used > 60_000) await hangUp(wid)
}
export function startStorage() { setInterval(() => { if (!busy && (live.size || get('SELECT 1 FROM outbox LIMIT 1'))) flush().catch((e) => console.error(e)) }, 1000).unref() }
export async function stopStorage() { await Promise.race([flush().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]); for (const wid of [...live.keys()]) await hangUp(wid) }

/** Remembers the address and queues everything the company has. What the database had from before and is no longer here is removed from it. */
async function attach(wid: string, url: string, t: Target, remote: Remote) {
  // Nothing is delivered meanwhile: it could go to the old database and be taken as saved in the new one.
  while (busy) await busy.catch(() => {})
  return (busy = change(wid, url, t, remote).finally(() => { busy = null }))
}
async function change(wid: string, url: string, t: Target, remote: Remote) {
  const before: [string, string][] = []
  for (const x of [...NAMES, 'files']) for (const id of await remote.ids(x, wid)) before.push([x, id])
  await hangUp(wid)
  tx(() => {
    run('INSERT INTO databases(wid,kind,host,url,since) VALUES(?,?,?,?,?) ON CONFLICT(wid) DO UPDATE SET kind=excluded.kind,host=excluded.host,url=excluded.url,since=excluded.since,saved_at=NULL,error=NULL', wid, t.kind, t.host, seal(url), Date.now())
    run('DELETE FROM synced WHERE wid=?', wid)
    for (const [x, id] of before) { run('INSERT OR IGNORE INTO synced VALUES(?,?,?)', wid, x, id); if (x !== 'files') run('INSERT INTO outbox(tbl,key) VALUES(?,?) ON CONFLICT DO NOTHING', x, id) }
    for (const x of NAMES) if (x !== 'users') run(`INSERT INTO outbox(tbl,key) SELECT '${x}', ${keyOf(x, 'r')} FROM ${x} r WHERE ${TABLES[x].wid}=? ON CONFLICT DO NOTHING`, wid)
  })
  wait.delete(wid)
}
async function reach<T>(url: string, f: (remote: Remote, t: Target) => Promise<T>): Promise<T> {
  const t = parse(url)
  let remote: Remote | undefined
  try { remote = await open(t, NAMES); await remote.setup(); return await f(remote, t) }
  catch (e) { if ((e as { status?: number }).status) throw e; return fail(explain(e, t), 502) }
  finally { await remote?.close() }
}

const pending = (wid: string) => NAMES.reduce((n, x) => n + (get(`SELECT count(*) n FROM outbox o WHERE o.tbl='${x}' AND (EXISTS(SELECT 1 FROM ${x} r WHERE ${match(x).replaceAll('?1', 'o.key')} AND ${TABLES[x].wid}=?) OR EXISTS(SELECT 1 FROM synced s WHERE s.wid=? AND s.tbl=o.tbl AND s.key=o.key))`, wid, wid)!.n as number), 0)

export function storageRoutes(ws: Hono<Env>) {
  ws.get('/storage', (c) => {
    if (!c.get('me').isOwner) fail('Only the owner can see the database.', 403)
    const d = get('SELECT kind, host, saved_at, since, error FROM databases WHERE wid=?', c.get('w').id)
    return c.json(d ? { kind: d.kind, host: d.host, savedAt: d.saved_at, since: d.since, error: d.error, pending: pending(c.get('w').id) } : null)
  })
  ws.put('/storage', async (c) => {
    if (!c.get('me').isOwner) fail('Only the owner can connect the database.', 403)
    limit(c, 'storage', 20)
    const url = str((await c.req.json()).url, 'Connection string', 2000), wid = c.get('w').id
    const kind = await reach(url, async (remote, t) => { await attach(wid, url, t, remote); return t.kind })
    audit(c, 'Connected a database', kind)
    void flush().catch((e) => console.error(e))
    return c.json({ kind })
  })
}

// ---------- Recovering a company in a new server ----------
const columns = (t: string) => new Set(all(`PRAGMA table_info(${t})`).map((r) => r.name as string))
export function restoreRoutes(api: Hono) {
  const mine = (c: Parameters<typeof currentUser>[0]) => { const u = currentUser(c); if (!u?.instanceOwner) fail('Only the owner of this install can create companies.', 403); limit(c, 'storage', 20); return u! }
  api.post('/restore/look', async (c) => {
    mine(c)
    const url = str((await c.req.json()).url, 'Connection string', 2000)
    return c.json(await reach(url, async (r) => (await r.read('workspaces')).map((w) => ({ id: w.wid, name: String(w.data.name), at: w.at, here: !!get('SELECT 1 FROM workspaces WHERE id=?', w.wid) }))))
  })
  api.post('/restore', async (c) => {
    const user = mine(c), v = await c.req.json(), url = str(v.url, 'Connection string', 2000), wid = str(v.id, 'Company', 40)
    if (get('SELECT 1 FROM workspaces WHERE id=?', wid)) fail('That company is already here.', 409)
    await reach(url, async (remote, t) => {
      const rows = new Map<string, Row[]>(), files: [string, Buffer][] = []
      for (const x of NAMES) rows.set(x, await remote.read(x, wid))
      if (!rows.get('workspaces')!.length) fail('That company is not in the database.', 404)
      for (const name of await remote.ids('files', wid)) { const b = /^[a-f0-9]{24}\.(png|jpg|gif|webp|woff2|woff|otf|ttf)$/.test(name) && (await remote.readFile(wid, name)); if (b) files.push([name, b]) }
      tx(() => {
        db.exec('PRAGMA defer_foreign_keys=ON')
        for (const x of NAMES) {
          const known = columns(x)
          for (const c of [...(PRIVATE[x] ?? []), ...(NUMBERED.includes(x) ? ['id'] : [])]) known.delete(c)
          for (const { data } of rows.get(x)!) {
            if (x === 'workspaces') { data.id = wid; data.owner_id = user.id }
            const use = Object.keys(data).filter((k) => known.has(k))
            const done = run(`INSERT INTO ${x}(${use.join(',')}) VALUES(${use.map(() => '?').join(',')}) ${x === 'users' ? 'ON CONFLICT(id) DO NOTHING' : ''}`, ...use.map((k) => data[k] as string | number | null))
            // Nothing in someone's database can end up inside another company.
            if (x !== 'users' && get(`SELECT ${TABLES[x].wid} AS wid FROM ${x} r WHERE r.rowid=?`, Number(done.lastInsertRowid))?.wid !== wid) fail('The data in that database is damaged.')
          }
        }
        run('UPDATE activity SET author_id=NULL WHERE wid=? AND author_id NOT IN (SELECT id FROM users)', wid)
        run('INSERT OR IGNORE INTO members VALUES(?,?,?)', wid, user.id, '[]')
      })
      for (const [name, bytes] of files) if (!existsSync(join(UPLOAD_DIR, name))) writeFileSync(join(UPLOAD_DIR, name), bytes)
      await attach(wid, url, t, remote)
    })
    syncSoon(wid); void flush().catch((e) => console.error(e))
    return c.json({ id: wid })
  })
}
