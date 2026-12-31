// Activity sent by the script in the company's game, and everything Settings shows about it.
import type { Hono } from 'hono'
import { readFileSync } from 'node:fs'
import { all, get, newId, run, tx, sha } from './db.ts'
import { limit, PUBLIC_URL } from './auth.ts'
import { fail, int, list, str } from './input.ts'
import { changed } from './live.ts'
import { period } from './time.ts'
import { audit, need, staff, type Env } from './workspace.ts'

export const GAP = 150_000 // A person missing for longer than this starts a new visit.
const AFK = 5
export const afkOf = (wid: string): number => JSON.parse(get('SELECT tracking FROM workspaces WHERE id=?', wid)?.tracking ?? '{}').afk ?? AFK
/** The last call with a wrong key, so the owner finds out why nothing arrives. */
const refused = new Map<string, number>()
const seconds = (v: unknown, max: number) => Math.min(max, Math.max(0, Number(v) || 0)) * 1000

/** id, how long since they did something, how long since they left, and how long they have been in since the last message. */
type Entry = { id: number; idle: number; ago: number; here: number }
const entry = (p: any): Entry => (typeof p === 'object' && p ? { id: Number(p.id), idle: seconds(p.idle, 86400), ago: seconds(p.ago, 600), here: seconds(p.here, 600) } : { id: Number(p), idle: 0, ago: 0, here: 0 })

export function trackerIngest(api: Hono) {
  api.post('/ingest/:wid', async (c) => {
    const wid = c.req.param('wid')
    limit(c, 'ingest' + wid, 600)
    const row = get('SELECT ingest_hash FROM workspaces WHERE id=?', wid)
    const key = c.req.header('authorization')?.replace(/^Bearer /, '') ?? ''
    if (!row?.ingest_hash || sha(key) !== row.ingest_hash) { if (row) refused.set(wid, Date.now()); fail('Wrong key.', 401) }
    refused.delete(wid)
    const v = await c.req.json(), job = str(v.job, 'Job', 80), now = Date.now(), place = /^\d{1,20}$/.test(String(v.place ?? '')) ? String(v.place) : '', afk = afkOf(wid) * 60_000
    const known = new Set(staff(wid).map((p) => p.id)), sent = new Map(list(v.players, 'Players', 1500).map((p) => [Number(p?.id ?? p), entry(p)]))
    const here = v.studio === true ? [] : [...sent.values()].filter((p) => known.has(p.id))
    let counted = 0
    tx(() => {
      if (place) run('INSERT INTO games(wid,place,name,seen_at,tested_at) VALUES(?1,?2,?3,?4,?5) ON CONFLICT DO UPDATE SET name=excluded.name, seen_at=MAX(seen_at,excluded.seen_at), tested_at=COALESCE(excluded.tested_at,tested_at)', wid, place, str(String(v.name || place), 'Name', 100), v.studio === true ? 0 : now, v.studio === true ? now : null)
      for (const p of here) {
        const until = now - p.ago, came = until - Math.min(p.here, GAP), stay = get('SELECT id FROM stays WHERE wid=? AND user_id=? AND job=? AND gone=0 AND end>? ORDER BY end DESC LIMIT 1', wid, p.id, job, now - GAP - p.ago)
        // The whole time inside, whether they are doing something or not. What counts for quotas is in activity.
        if (stay) run('UPDATE stays SET end=MAX(end,?), gone=? WHERE id=?', until, +(p.ago > 0), stay.id)
        else run('INSERT INTO stays(id,wid,user_id,start,end,job,place,gone) VALUES(?,?,?,?,?,?,?,?)', newId(), wid, p.id, came, until, job, place, +(p.ago > 0))
        const open = get('SELECT id, start, end FROM activity WHERE wid=? AND user_id=? AND job=? AND end>? ORDER BY end DESC LIMIT 1', wid, p.id, job, now - GAP - p.ago)
        if (afk && p.idle >= afk) {
          // Connected but not there: the visit ends when they last did something.
          const real = until - p.idle
          if (open && real <= open.start) run('DELETE FROM activity WHERE id=?', open.id)
          else if (open && real < open.end) run('UPDATE activity SET end=? WHERE id=?', real, open.id)
          continue
        }
        counted++
        if (open) run('UPDATE activity SET end=MAX(end,?) WHERE id=?', until, open.id)
        else run('INSERT INTO activity(id,wid,user_id,start,end,job,place) VALUES(?,?,?,?,?,?,?)', newId(), wid, p.id, came, until, job, place)
      }
    })
    if (here.length) changed(wid, 'activity')
    return c.json({ counted })
  })
}

const xml = (s: string) => s.replace(/[<>&"]/g, (x) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[x]!)
const code = (s: string) => `<![CDATA[${s.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`
const source = (name: string) => readFileSync(new URL(`../roblox/${name}`, import.meta.url), 'utf8')
/** RunContext: 1 is the server, 2 the client. With it the script works wherever it is dropped. */
const item = (id: number, name: string, context: number, disabled: boolean, text: string, inside = '') => `<Item class="Script" referent="RBX${id}"><Properties><bool name="Disabled">${disabled}</bool><string name="Name">${xml(name)}</string><token name="RunContext">${context}</token><ProtectedString name="Source">${code(text)}</ProtectedString></Properties>${inside}</Item>`
export function model(address: string, groupId: string) {
  const main = source('Tracker.server.luau').replace('"https://YOUR-DASHBOARD/api/ingest/YOUR-COMPANY"', JSON.stringify(address)).replace('GROUP_ID = 0', `GROUP_ID = ${groupId}`)
  return `<roblox version="4">${item(0, 'Baseplate', 1, false, main, item(1, 'Input', 2, true, source('Input.client.luau')))}</roblox>`
}

export function trackerRoutes(ws: Hono<Env>) {
  ws.get('/tracker', (c) => {
    need(c, 'integrations')
    const w = c.get('w'), [from, to] = period(w.timezone, 'week'), address = `${PUBLIC_URL}/api/ingest/${w.id}`, host = new URL(PUBLIC_URL).hostname
    const spent = new Map(all('SELECT place, SUM(MIN(end,?)-MAX(start,?)) ms FROM activity WHERE wid=? AND end>? AND start<? GROUP BY place', to, from, w.id, from, to).map((r) => [r.place, Math.floor(r.ms / 60000)]))
    return c.json({
      address, domain: host, key: !!get('SELECT ingest_hash FROM workspaces WHERE id=?', w.id)!.ingest_hash, afk: afkOf(w.id), refused: refused.get(w.id) ?? null,
      // Roblox runs games on its own machines, which can't open an address of this computer or this network.
      reachable: PUBLIC_URL.startsWith('https://') && !/^(localhost|.*\.local|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host),
      games: all('SELECT place, name, seen_at, tested_at FROM games WHERE wid=? ORDER BY seen_at DESC', w.id).map((g) => ({ id: g.place, name: g.name, seenAt: g.seen_at || null, testedAt: g.tested_at, minutes: spent.get(g.place) ?? 0 })),
    })
  })
  ws.put('/tracker', async (c) => {
    need(c, 'integrations')
    run('UPDATE workspaces SET tracking=? WHERE id=?', JSON.stringify({ afk: int((await c.req.json()).afk, 'Minutes', 0, 60) }), c.get('w').id)
    audit(c, 'Edited integrations')
    return c.json({ ok: true })
  })
  ws.get('/tracker/baseplate.rbxmx', (c) => {
    need(c, 'integrations')
    c.header('Content-Disposition', 'attachment; filename="Baseplate.rbxmx"')
    return c.body(model(`${PUBLIC_URL}/api/ingest/${c.get('w').id}`, c.get('w').groupId), 200, { 'Content-Type': 'application/xml; charset=utf-8' })
  })
}
