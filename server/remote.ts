// The database each company brings: Supabase (Postgres) or MongoDB. Both keep the same thing, one table
// or collection per kind of data, so the rest of the server doesn't need to know which one it is.
import { readFileSync } from 'node:fs'
import { rootCertificates } from 'node:tls'
import type { Binary, MongoClient } from 'mongodb'
import type { Client } from 'pg'
import { fail } from './input.ts'

export type Row = { id: string; data: Record<string, unknown> }
export type Target = { kind: 'supabase' | 'mongodb'; host: string; user: string; pass: string; db: string; srv: boolean; query: URLSearchParams }
export interface Remote {
  /** Creates what is missing. Also proves that we can write. */
  setup(): Promise<void>
  put(table: string, wid: string, rows: Row[]): Promise<void>
  drop(table: string, wid: string, ids: string[]): Promise<void>
  ids(table: string, wid: string): Promise<string[]>
  read(table: string, wid?: string): Promise<(Row & { wid: string; at: number })[]>
  putFile(wid: string, name: string, bytes: Buffer): Promise<void>
  readFile(wid: string, name: string): Promise<Buffer | null>
  close(): Promise<void>
}

const WAIT = 10_000
/** This server opens the connection, so by default it only goes to these two services and never to a machine of the local network. */
const HOSTS = /(^|\.)(supabase\.(co|com)|mongodb\.net)$/
const OPEN = process.env.DATABASE_HOSTS === 'any'
const CA = [...rootCertificates, readFileSync(new URL('./supabase-ca.pem', import.meta.url), 'utf8')]

/** Reads what the owner pastes. Only the parts we know are kept: these addresses can also carry options that read files of this server. */
export function parse(text: string): Target {
  const s = text.trim().replace(/^["']|["']$/g, '')
  if (/^(sb_|sbp_|eyJ)/.test(s) || /^https?:\/\//.test(s)) fail('That is an API key or a web address. Paste the connection string, which starts with postgresql:// or mongodb+srv://')
  const m = s.match(/^(postgres(?:ql)?|mongodb(?:\+srv)?):\/\/([^:/?]+):(.*)@([^@/?\s]+)(?:\/([^?\s]*))?(?:\?(\S*))?$/s)
  if (!m) return fail('That is not a connection string. It starts with postgresql:// or mongodb+srv:// and includes the user and the password.')
  const plain = (x: string) => { try { return decodeURIComponent(x) } catch { return x } }
  const [, protocol, user, pass, host, db = '', query = ''] = m, mongo = protocol.startsWith('mongodb')
  if (!pass || /^[[<].*[\]>]$/.test(plain(pass))) fail('Put your real password in place of the example one, brackets included.')
  for (const h of host.split(',')) if (!OPEN && !HOSTS.test(h.replace(/:\d+$/, '').toLowerCase())) fail('Only Supabase and MongoDB Atlas databases can be used here. Whoever runs this server can allow others with DATABASE_HOSTS=any.')
  return { kind: mongo ? 'mongodb' : 'supabase', host: host.toLowerCase(), user: plain(user), pass: plain(pass), db: plain(db), srv: protocol.endsWith('+srv'), query: new URLSearchParams(query) }
}

/** A sentence the owner can act on, never with the password inside. */
export function explain(e: unknown, t: Target): string {
  const x = e as { code?: string | number; message?: string; name?: string }, code = String(x.code ?? ''), text = String(x.message ?? e)
  if (code === '28P01' || code === '18' || code === '8000' || /authentication failed|bad auth/i.test(text)) return 'The user or the password is not right.'
  if (/tenant or user not found|ENOIDENTIFIER/i.test(text)) return 'Supabase does not know that project or user. Copy the connection string again.'
  if (code === '42501' || code === '13' || /permission denied|not authorized/i.test(text)) return 'That user can’t create tables. Use one that can write in the database.'
  if (t.kind === 'supabase' && /^db\./.test(t.host) && /ENETUNREACH|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|timeout/i.test(code + text)) return 'This server can’t reach the direct address. In Supabase, copy the one called Session pooler.'
  if (t.kind === 'mongodb' && (x.name === 'MongoServerSelectionError' || /ETIMEOUT|timed out|tlsv1 alert/i.test(code + text))) return 'MongoDB does not let this server in. In Atlas, open Network Access and allow its IP address.'
  if (/ENOTFOUND|EAI_AGAIN|querySrv/i.test(code + text)) return 'That address does not exist. Check that you copied it whole. The project may also be paused.'
  return `The database answered: ${text.replaceAll(t.pass, '•••').replaceAll(encodeURIComponent(t.pass), '•••').replace(/\/\/[^@\s]*@/g, '//').slice(0, 160)}`
}

/** Postgres refuses these two kinds of broken characters inside JSON. */
const clean = (r: Row): Row => ({ id: r.id, data: Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, typeof v === 'string' ? v.replaceAll('\0', '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD') : v])) })

async function postgres(t: Target, tables: readonly string[]): Promise<Remote> {
  const { default: pg } = await import('pg')
  const [host, port] = t.host.split(':')
  const db: Client = new pg.Client({ host, port: Number(port ?? 5432), user: t.user, password: t.pass, database: t.db || 'postgres', connectionTimeoutMillis: WAIT, query_timeout: 60_000, keepAlive: true, application_name: 'baseplate',
    ssl: OPEN && t.query.get('sslmode') === 'disable' ? false : { ca: CA, servername: host } })
  let broken: Error | null = null
  db.on('error', (e) => { broken = e })
  await db.connect()
  const q = async (sql: string, p: unknown[] = []) => { if (broken) throw broken; return (await db.query(sql, p)).rows }
  return {
    // Its own schema: Supabase only publishes "public" in its API, so none of this can be read with the project's public key.
    setup: async () => {
      await q('CREATE SCHEMA IF NOT EXISTS baseplate')
      for (const x of tables) await q(`CREATE TABLE IF NOT EXISTS baseplate.${x}(company text NOT NULL, id text NOT NULL, data jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(company,id))`)
      await q('CREATE TABLE IF NOT EXISTS baseplate.files(company text NOT NULL, id text NOT NULL, bytes bytea NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(company,id))')
      for (const x of [...tables, 'files']) await q(`ALTER TABLE baseplate.${x} ENABLE ROW LEVEL SECURITY`)
    },
    put: async (x, wid, rows) => { await q(`INSERT INTO baseplate.${x}(company,id,data) SELECT $1, r.id, r.data FROM jsonb_to_recordset($2::jsonb) AS r(id text, data jsonb) ON CONFLICT(company,id) DO UPDATE SET data=excluded.data, saved_at=now()`, [wid, JSON.stringify(rows.map(clean))]) },
    drop: async (x, wid, ids) => { await q(`DELETE FROM baseplate.${x} WHERE company=$1 AND id=ANY($2::text[])`, [wid, ids]) },
    ids: async (x, wid) => (await q(`SELECT id FROM baseplate.${x} WHERE company=$1`, [wid])).map((r) => r.id),
    read: async (x, wid) => (await q(`SELECT company, id, data, saved_at FROM baseplate.${x} ${wid ? 'WHERE company=$1' : ''}`, wid ? [wid] : [])).map((r) => ({ wid: r.company, id: r.id, data: r.data, at: +r.saved_at })),
    putFile: async (wid, name, bytes) => { await q('INSERT INTO baseplate.files(company,id,bytes) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [wid, name, bytes]) },
    readFile: async (wid, name) => (await q('SELECT bytes FROM baseplate.files WHERE company=$1 AND id=$2', [wid, name]))[0]?.bytes ?? null,
    close: async () => { await db.end().catch(() => {}) },
  }
}

async function mongo(t: Target): Promise<Remote> {
  const { MongoClient } = await import('mongodb'), keep = new URLSearchParams()
  for (const k of ['authSource', 'replicaSet', ...(OPEN ? ['authMechanism', 'tls', 'ssl', 'directConnection'] : [])]) { const v = t.query.get(k); if (v) keep.set(k, v) }
  if (!OPEN) keep.set('tls', 'true')
  const client: MongoClient = new MongoClient(`mongodb${t.srv ? '+srv' : ''}://${encodeURIComponent(t.user)}:${encodeURIComponent(t.pass)}@${t.host}/?${keep}`, { serverSelectionTimeoutMS: WAIT, connectTimeoutMS: WAIT, socketTimeoutMS: 60_000, maxPoolSize: 2, appName: 'baseplate' })
  type Doc = { _id: string; company: string; id: string; data?: Row['data']; bytes?: Buffer | Binary; saved_at: Date }
  try { await client.connect() } catch (e) { await client.close().catch(() => {}); throw e }
  const at = (x: string) => client.db(t.db || 'baseplate').collection<Doc>('baseplate_' + x), key = (wid: string, id: string) => `${wid}:${id}`
  return {
    setup: async () => { await at('about').updateOne({ _id: 'baseplate' }, { $set: { company: '', id: 'baseplate', saved_at: new Date() } }, { upsert: true }) },
    put: async (x, wid, rows) => { await at(x).bulkWrite(rows.map((r) => ({ replaceOne: { filter: { _id: key(wid, r.id) }, replacement: { company: wid, id: r.id, data: r.data, saved_at: new Date() }, upsert: true } })), { ordered: false }) },
    drop: async (x, wid, ids) => { await at(x).deleteMany({ _id: { $in: ids.map((id) => key(wid, id)) } }) },
    ids: async (x, wid) => (await at(x).find({ company: wid }, { projection: { id: 1 } }).toArray()).map((r) => r.id),
    read: async (x, wid) => (await at(x).find(wid ? { company: wid } : {}).toArray()).map((r) => ({ wid: r.company, id: r.id, data: r.data ?? {}, at: +r.saved_at })),
    putFile: async (wid, name, bytes) => { await at('files').replaceOne({ _id: key(wid, name) }, { company: wid, id: name, bytes, saved_at: new Date() }, { upsert: true }) },
    readFile: async (wid, name) => { const b = (await at('files').findOne({ _id: key(wid, name) }))?.bytes; return b ? Buffer.from(b instanceof Uint8Array ? b : b.buffer) : null },
    close: async () => { await client.close().catch(() => {}) },
  }
}

export const open = (t: Target, tables: readonly string[]): Promise<Remote> => (t.kind === 'mongodb' ? mongo(t) : postgres(t, tables))
