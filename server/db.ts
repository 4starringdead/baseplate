import { DatabaseSync } from 'node:sqlite'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** DEMO=1 tries it with a made-up company. DEMO=new is for creating that company: see company.ts. */
export const NEW_DEMO = process.env.DEMO === 'new'
export const DEMO = process.env.DEMO === '1' || NEW_DEMO
export const DEMO_HOME = process.env.DEMO_HOME ?? fileURLToPath(new URL('../demo', import.meta.url))
export const DATA_DIR = process.env.DATA_DIR ?? 'data'
export const UPLOAD_DIR = join(DATA_DIR, 'uploads')
mkdirSync(UPLOAD_DIR, { recursive: true })

// The demo starts from the company saved in the project, and again each time another one is saved. What was there is set aside, not deleted.
if (DEMO && !NEW_DEMO && existsSync(join(DEMO_HOME, 'company.db'))) {
  const saved = createHash('sha256').update(readFileSync(join(DEMO_HOME, 'company.db'))).digest('hex'), stamp = join(DATA_DIR, 'demo-from')
  if (!existsSync(join(DATA_DIR, 'demo.db')) || !existsSync(stamp) || readFileSync(stamp, 'utf8') !== saved) {
    if (existsSync(join(DATA_DIR, 'demo.db'))) {
      const aside = join(DATA_DIR, `before-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}`)
      mkdirSync(aside, { recursive: true })
      for (const f of ['demo.db', 'demo.db-wal', 'demo.db-shm', 'demo-day', 'uploads']) if (existsSync(join(DATA_DIR, f))) renameSync(join(DATA_DIR, f), join(aside, f))
      if (existsSync(join(DATA_DIR, 'secret.key'))) cpSync(join(DATA_DIR, 'secret.key'), join(aside, 'secret.key'))
      mkdirSync(UPLOAD_DIR, { recursive: true })
    }
    cpSync(join(DEMO_HOME, 'company.db'), join(DATA_DIR, 'demo.db')); cpSync(join(DEMO_HOME, 'day'), join(DATA_DIR, 'demo-day'))
    if (existsSync(join(DEMO_HOME, 'uploads'))) cpSync(join(DEMO_HOME, 'uploads'), UPLOAD_DIR, { recursive: true })
    writeFileSync(stamp, saved)
  }
}

export const db = new DatabaseSync(join(DATA_DIR, DEMO ? 'demo.db' : 'baseplate.db'))
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000')

// Append new migrations at the end. Never edit one that has been released.
const MIGRATIONS: (string | (() => void))[] = [`
CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT NOT NULL, display_name TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '', instance_owner INTEGER NOT NULL DEFAULT 0);
CREATE TABLE auth_sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE TABLE workspaces(id TEXT PRIMARY KEY, name TEXT NOT NULL, group_id TEXT NOT NULL, language TEXT NOT NULL, timezone TEXT NOT NULL, theme TEXT NOT NULL,
  setup_step TEXT, owner_id INTEGER NOT NULL REFERENCES users(id), secrets TEXT NOT NULL DEFAULT '{}', ingest_hash TEXT, synced_at INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE roles(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, id TEXT NOT NULL, name TEXT NOT NULL, rank INTEGER NOT NULL, member_count INTEGER NOT NULL DEFAULT 0, perms TEXT NOT NULL DEFAULT '[]', PRIMARY KEY(wid,id));
CREATE TABLE members(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), roles TEXT NOT NULL, PRIMARY KEY(wid,user_id));
CREATE TABLE collections(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL, fields TEXT NOT NULL, voting INTEGER NOT NULL, view_roles TEXT NOT NULL DEFAULT '[]', add_roles TEXT NOT NULL DEFAULT '[]');
CREATE TABLE records(id TEXT PRIMARY KEY, collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE, data TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL);
CREATE TABLE votes(record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, PRIMARY KEY(record_id,user_id));
CREATE TABLE pages(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, slug TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL, template TEXT NOT NULL, roles TEXT NOT NULL DEFAULT '[]', hidden INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL, blocks TEXT NOT NULL, UNIQUE(wid,slug));
CREATE TABLE posts(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, image TEXT NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE activity(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), start INTEGER NOT NULL, end INTEGER NOT NULL, job TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '');
CREATE INDEX activity_range ON activity(wid,user_id,end);
CREATE TABLE quotas(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL, metric TEXT NOT NULL, target INTEGER NOT NULL, period TEXT NOT NULL, roles TEXT NOT NULL);
CREATE TABLE notices(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), start TEXT NOT NULL, end TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', reviewer_id INTEGER, at INTEGER NOT NULL);
CREATE TABLE session_types(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL, color TEXT NOT NULL, slots TEXT NOT NULL);
CREATE TABLE sessions(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, type_id TEXT NOT NULL REFERENCES session_types(id) ON DELETE CASCADE, title TEXT NOT NULL, start INTEGER NOT NULL, minutes INTEGER NOT NULL, host_id INTEGER NOT NULL REFERENCES users(id));
CREATE INDEX sessions_range ON sessions(wid,start);
CREATE TABLE claims(session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, slot TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY(session_id,user_id));
CREATE TABLE docs(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, roles TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL);
CREATE TABLE signatures(doc_id TEXT NOT NULL REFERENCES docs(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), version INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(doc_id,user_id));
CREATE TABLE staff_log(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), author_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE audit(id INTEGER PRIMARY KEY AUTOINCREMENT, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, at INTEGER NOT NULL);
`, `
ALTER TABLE workspaces ADD COLUMN nav TEXT NOT NULL DEFAULT '{}';
ALTER TABLE workspaces ADD COLUMN words TEXT NOT NULL DEFAULT '{}';
ALTER TABLE workspaces ADD COLUMN sign_in TEXT NOT NULL DEFAULT '{}';
ALTER TABLE pages ADD COLUMN look TEXT NOT NULL DEFAULT '{}';
CREATE TABLE media(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, kind TEXT NOT NULL, name TEXT NOT NULL, url TEXT NOT NULL, at INTEGER NOT NULL);
`, `
ALTER TABLE roles ADD COLUMN limits TEXT NOT NULL DEFAULT '{}';
ALTER TABLE pages ADD COLUMN editors TEXT NOT NULL DEFAULT '[]';
ALTER TABLE collections ADD COLUMN manage_roles TEXT NOT NULL DEFAULT '[]';
CREATE TABLE teams(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL, color TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '[]', limits TEXT NOT NULL DEFAULT '{}', roles TEXT NOT NULL DEFAULT '[]', people TEXT NOT NULL DEFAULT '[]');
CREATE TABLE person_rules(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), allow TEXT NOT NULL, deny TEXT NOT NULL, PRIMARY KEY(wid,user_id));
CREATE TABLE forms(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, slug TEXT NOT NULL, name TEXT NOT NULL, open INTEGER NOT NULL DEFAULT 0, fields TEXT NOT NULL, settings TEXT NOT NULL, blocks TEXT NOT NULL, look TEXT NOT NULL DEFAULT '{}', at INTEGER NOT NULL, UNIQUE(wid,slug));
CREATE TABLE submissions(id TEXT PRIMARY KEY, form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id), fields TEXT NOT NULL, answers TEXT NOT NULL, score INTEGER, total INTEGER, status TEXT NOT NULL DEFAULT 'pending', reply TEXT NOT NULL DEFAULT '', reviewer_id INTEGER, at INTEGER NOT NULL, decided_at INTEGER);
CREATE INDEX submissions_form ON submissions(form_id, status, at);
CREATE TABLE submission_notes(id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE submission_votes(submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, value INTEGER NOT NULL, PRIMARY KEY(submission_id,user_id));
`, () => {
  // Some permissions were split into smaller ones: everyone keeps what they could already do.
  const split: Record<string, string[]> = { 'wall.manage': ['wall.pin', 'wall.delete'], 'sessions.view': ['sessions.view', 'sessions.claim'], 'sessions.manage': ['sessions.manage', 'sessions.types'],
    'staff.manage': ['staff.notes', 'staff.write', 'staff.delete'], 'docs.manage': ['docs.manage', 'docs.signatures'], design: ['design', 'look', 'lists', 'company'] }
  for (const r of db.prepare('SELECT wid, id, perms FROM roles').all() as any[]) db.prepare('UPDATE roles SET perms=? WHERE wid=? AND id=?').run(JSON.stringify([...new Set((JSON.parse(r.perms) as string[]).flatMap((p) => split[p] ?? [p]))]), r.wid, r.id)
}, `
ALTER TABLE pages ADD COLUMN rev INTEGER NOT NULL DEFAULT 1;
CREATE TABLE page_versions(id INTEGER PRIMARY KEY AUTOINCREMENT, page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), blocks TEXT NOT NULL, look TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX page_versions_page ON page_versions(page_id, id);
CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL, data TEXT NOT NULL, link TEXT NOT NULL, at INTEGER NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
CREATE INDEX notifications_user ON notifications(wid, user_id, id);
CREATE TABLE reactions(post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, emoji TEXT NOT NULL, PRIMARY KEY(post_id, user_id, emoji));
`, `
ALTER TABLE workspaces ADD COLUMN profile TEXT NOT NULL DEFAULT '';
CREATE TABLE person_info(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), info TEXT NOT NULL, PRIMARY KEY(wid,user_id));
`, `
CREATE TABLE poll_votes(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, block_id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), choice TEXT NOT NULL, PRIMARY KEY(wid,block_id,user_id));
`, `
CREATE TABLE databases(wid TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE, kind TEXT NOT NULL, host TEXT NOT NULL, url TEXT NOT NULL, since INTEGER NOT NULL, saved_at INTEGER, error TEXT);
CREATE TABLE outbox(id INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, key TEXT NOT NULL, UNIQUE(tbl,key));
CREATE TABLE synced(wid TEXT NOT NULL, tbl TEXT NOT NULL, key TEXT NOT NULL, PRIMARY KEY(wid,tbl,key)) WITHOUT ROWID;
CREATE INDEX synced_key ON synced(tbl,key);
`, `
ALTER TABLE activity ADD COLUMN place TEXT NOT NULL DEFAULT '';
ALTER TABLE activity ADD COLUMN author_id INTEGER;
ALTER TABLE workspaces ADD COLUMN tracking TEXT NOT NULL DEFAULT '{}';
CREATE TABLE games(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, place TEXT NOT NULL, name TEXT NOT NULL, seen_at INTEGER NOT NULL, tested_at INTEGER, PRIMARY KEY(wid,place));
`, `
ALTER TABLE workspaces ADD COLUMN dialogs TEXT NOT NULL DEFAULT '{}';
${['activity', 'notices', 'sessions', 'posts', 'staff_log'].map((x) => `ALTER TABLE ${x} ADD COLUMN extra TEXT NOT NULL DEFAULT '[]';`).join('\n')}
`, `
ALTER TABLE workspaces ADD COLUMN discipline TEXT NOT NULL DEFAULT '';
ALTER TABLE quotas ADD COLUMN unit TEXT NOT NULL DEFAULT '';
CREATE TABLE quota_marks(quota_id TEXT NOT NULL REFERENCES quotas(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), start INTEGER NOT NULL, value INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', author_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL, PRIMARY KEY(quota_id,user_id,start));
CREATE TABLE sanctions(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), author_id INTEGER NOT NULL REFERENCES users(id), type TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, points INTEGER NOT NULL, reason TEXT NOT NULL,
  at INTEGER NOT NULL, expires_at INTEGER, until INTEGER, seen_at INTEGER, reply TEXT NOT NULL DEFAULT '', reply_at INTEGER, revoked_at INTEGER, revoker_id INTEGER, revoke_note TEXT NOT NULL DEFAULT '', extra TEXT NOT NULL DEFAULT '[]');
CREATE INDEX sanctions_user ON sanctions(wid, user_id, at);
CREATE TABLE proposals(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), author_id INTEGER NOT NULL REFERENCES users(id), from_id TEXT NOT NULL, from_name TEXT NOT NULL, to_id TEXT NOT NULL, to_name TEXT NOT NULL, up INTEGER NOT NULL, reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', note TEXT NOT NULL DEFAULT '', reviewer_id INTEGER, at INTEGER NOT NULL, decided_at INTEGER, extra TEXT NOT NULL DEFAULT '[]');
CREATE INDEX proposals_user ON proposals(wid, user_id, at);
`, () => {
  // Whoever could write warnings can give sanctions and propose ranks.
  for (const t of ['roles', 'teams']) for (const r of db.prepare(`SELECT rowid, perms FROM ${t}`).all() as any[]) { const p = JSON.parse(r.perms) as string[]; if (p.includes('staff.write')) db.prepare(`UPDATE ${t} SET perms=? WHERE rowid=?`).run(JSON.stringify([...new Set([...p, 'staff.sanction', 'staff.propose'])]), r.rowid) }
}, `
CREATE TABLE outsiders(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), roles TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(wid,user_id));
`, `
CREATE TABLE doc_folders(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, kind TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, roles TEXT NOT NULL, parent_id TEXT NOT NULL DEFAULT '');
ALTER TABLE docs ADD COLUMN url TEXT NOT NULL DEFAULT '';
ALTER TABLE docs ADD COLUMN folder_id TEXT NOT NULL DEFAULT '';
`, `
ALTER TABLE workspaces ADD COLUMN promotion TEXT NOT NULL DEFAULT '{}';
ALTER TABLE proposals ADD COLUMN checks TEXT NOT NULL DEFAULT '';
CREATE TABLE rank_since(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), role_id TEXT NOT NULL, at INTEGER NOT NULL, sure INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(wid,user_id));
`, () => {
  db.exec(`
CREATE TABLE tasks(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', due TEXT NOT NULL DEFAULT '', priority INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'todo', people TEXT NOT NULL DEFAULT '[]', team_id TEXT NOT NULL DEFAULT '', steps TEXT NOT NULL DEFAULT '[]', user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL, done_at INTEGER, reminded INTEGER NOT NULL DEFAULT 0);
CREATE INDEX tasks_wid ON tasks(wid, status);
CREATE TABLE courses(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', color TEXT NOT NULL, open INTEGER NOT NULL DEFAULT 0, roles TEXT NOT NULL DEFAULT '[]', lessons TEXT NOT NULL DEFAULT '[]', exam TEXT NOT NULL, practical INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE course_people(course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), done TEXT NOT NULL DEFAULT '[]', score INTEGER, tries INTEGER NOT NULL DEFAULT 0, tried_at INTEGER NOT NULL DEFAULT 0, exam_ok INTEGER NOT NULL DEFAULT 0, passed_at INTEGER, by_id INTEGER, PRIMARY KEY(course_id,user_id));
`)
  // Whoever manages quotas can give tasks, and whoever writes documents can write courses.
  for (const t of ['roles', 'teams']) for (const r of db.prepare(`SELECT rowid, perms FROM ${t}`).all() as any[]) {
    const p = JSON.parse(r.perms) as string[], more = [...(p.includes('quotas.manage') ? ['tasks.manage'] : []), ...(p.includes('docs.manage') ? ['courses.manage'] : [])]
    if (more.length) db.prepare(`UPDATE ${t} SET perms=? WHERE rowid=?`).run(JSON.stringify([...new Set([...p, ...more])]), r.rowid)
  }
}, `
ALTER TABLE doc_folders ADD COLUMN banner TEXT NOT NULL DEFAULT '';
ALTER TABLE notices ADD COLUMN note TEXT NOT NULL DEFAULT '';
`, `
CREATE TABLE doc_versions(id TEXT PRIMARY KEY, doc_id TEXT NOT NULL REFERENCES docs(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL);
CREATE INDEX doc_versions_doc ON doc_versions(doc_id, at);
ALTER TABLE workspaces ADD COLUMN report TEXT NOT NULL DEFAULT '';
ALTER TABLE quotas ADD COLUMN at INTEGER NOT NULL DEFAULT 0;
CREATE TABLE staff_seen(wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL, PRIMARY KEY(wid,user_id));
CREATE TABLE automations(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, trigger TEXT NOT NULL, roles TEXT NOT NULL DEFAULT '[]', actions TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL, paused TEXT NOT NULL DEFAULT '');
CREATE TABLE automation_runs(automation_id TEXT NOT NULL REFERENCES automations(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), key TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', PRIMARY KEY(automation_id,user_id,key));
`, `
ALTER TABLE claims ADD COLUMN state TEXT NOT NULL DEFAULT '';
ALTER TABLE claims ADD COLUMN minutes INTEGER;
ALTER TABLE claims ADD COLUMN by_id INTEGER REFERENCES users(id);
ALTER TABLE sessions ADD COLUMN series_id TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN checked_at INTEGER;
ALTER TABLE session_types ADD COLUMN place TEXT NOT NULL DEFAULT '';
ALTER TABLE workspaces ADD COLUMN attendance TEXT NOT NULL DEFAULT '';
ALTER TABLE workspaces ADD COLUMN cases TEXT NOT NULL DEFAULT '';
UPDATE sessions SET checked_at=0 WHERE start<unixepoch()*1000;
CREATE INDEX sessions_series ON sessions(series_id) WHERE series_id<>'';
CREATE TABLE session_series(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, type_id TEXT NOT NULL REFERENCES session_types(id) ON DELETE CASCADE, title TEXT NOT NULL, minutes INTEGER NOT NULL, extra TEXT NOT NULL DEFAULT '[]', host_id INTEGER NOT NULL REFERENCES users(id), days TEXT NOT NULL, time TEXT NOT NULL, every INTEGER NOT NULL DEFAULT 1, since TEXT NOT NULL, until TEXT NOT NULL DEFAULT '', made TEXT NOT NULL);
CREATE TABLE session_templates(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, name TEXT NOT NULL, type_id TEXT NOT NULL REFERENCES session_types(id) ON DELETE CASCADE, title TEXT NOT NULL, minutes INTEGER NOT NULL);
CREATE TABLE waitlist(session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, slot TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), at INTEGER NOT NULL, PRIMARY KEY(session_id,user_id));
CREATE TABLE cases(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, number INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, user_id INTEGER REFERENCES users(id), mask TEXT NOT NULL DEFAULT '', about_id INTEGER REFERENCES users(id), player TEXT NOT NULL DEFAULT '', assignee_id INTEGER REFERENCES users(id), status TEXT NOT NULL DEFAULT 'open', at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE INDEX cases_range ON cases(wid, updated_at);
CREATE TABLE case_posts(id TEXT PRIMARY KEY, case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id), body TEXT NOT NULL, inside INTEGER NOT NULL DEFAULT 0, event TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL);
CREATE INDEX case_posts_case ON case_posts(case_id, at);
`, `
CREATE TABLE stays(id TEXT PRIMARY KEY, wid TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), job TEXT NOT NULL, place TEXT NOT NULL DEFAULT '', start INTEGER NOT NULL, end INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0);
CREATE INDEX stays_range ON stays(wid, user_id, end);
INSERT INTO stays(id,wid,user_id,job,place,start,end) SELECT id,wid,user_id,job,place,start,end FROM activity WHERE job<>'manual';
`]

const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
for (let i = version; i < MIGRATIONS.length; i++) tx(() => { const m = MIGRATIONS[i]; if (typeof m === 'string') db.exec(m); else m(); db.exec(`PRAGMA user_version=${i + 1}`) })

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
}

type Val = string | number | null
export const all = <T = any>(sql: string, ...p: Val[]) => db.prepare(sql).all(...p) as T[]
export const get = <T = any>(sql: string, ...p: Val[]) => db.prepare(sql).get(...p) as T | undefined
export const run = (sql: string, ...p: Val[]) => db.prepare(sql).run(...p)

export const newId = () => randomBytes(9).toString('base64url')
export const sha = (s: string) => createHash('sha256').update(s).digest('hex')

// Database addresses, Roblox API keys and webhooks are encrypted with a key that lives next to the database, not in it.
const keyFile = join(DATA_DIR, 'secret.key')
if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32), { mode: 0o600 })
const KEY = readFileSync(keyFile)
export const secretKey = KEY

export function seal(text: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', KEY, iv)
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64')
}
export function unseal(text: string) {
  const raw = Buffer.from(text, 'base64')
  const d = createDecipheriv('aes-256-gcm', KEY, raw.subarray(0, 12))
  d.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')
}
