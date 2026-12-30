// The company that `npm run demo` shows. It is made once with `npm run demo:new` and saved in the `demo` folder of the
// project, so everyone who downloads it tries that one. Without that folder, demo.ts makes one up.
import { Hono } from 'hono'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { all, DATA_DIR, db, DEMO_HOME, get, NEW_DEMO, run, tx, UPLOAD_DIR } from './db.ts'
import { fail } from './input.ts'
import { period } from './time.ts'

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
  const names = new Set([...JSON.stringify(all('SELECT * FROM workspaces').concat(...['pages', 'media', 'posts', 'docs', 'doc_versions', 'doc_folders', 'courses', 'forms', 'person_info', 'records', 'sessions'].map((t) => all(`SELECT * FROM ${t}`)))).matchAll(/\/uploads\/([a-f0-9]{24}\.\w{3,5})/g)].map((m) => m[1]))
  copy.close()
  rmSync(pictures, { recursive: true, force: true })
  if (names.size) mkdirSync(pictures)
  for (const n of names) if (existsSync(join(UPLOAD_DIR, n))) copyFileSync(join(UPLOAD_DIR, n), join(pictures, n))
  rmSync(file, { force: true }); copyFileSync(fresh, file); rmSync(fresh)
  writeFileSync(join(DEMO_HOME, 'day'), String(Math.floor(Date.now() / DAY)))
  return c.json({ ok: true })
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
