// Keeps every open dashboard up to date. Each browser holds one stream (server-sent events);
// messages only say *what kind of thing* changed, and the browser asks for it again with its own permissions.
import type { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { currentUser } from './auth.ts'
import { get, newId, run } from './db.ts'
import { membership, readWorkspace, type Env } from './workspace.ts'

type Client = { id: string; wid: string; userId: number; seesStaff: boolean; at: string; send: (event: string, data: unknown) => void }
const clients = new Map<string, Client>()
const inside = (wid: string) => [...clients.values()].filter((c) => c.wid === wid)

export function changed(wid: string, topic: string, by = '') {
  for (const c of inside(wid)) if (c.id !== by) c.send('change', { topic })
}
/** Who has the dashboard open, and which canvas they are editing. */
export function online(wid: string) {
  const out = new Map<number, string>()
  for (const c of inside(wid)) if (!out.get(c.userId)) out.set(c.userId, c.at)
  return out
}
function presence(wid: string) {
  const now = [...online(wid)].map(([id, at]) => { const u = get('SELECT display_name, avatar FROM users WHERE id=?', id); return { id, at, displayName: u?.display_name ?? '', avatar: u?.avatar ?? '' } })
  for (const c of inside(wid)) c.send('online', c.seesStaff ? now : now.filter((x) => x.at.startsWith('edit:')))
}

/** Tells someone about something that concerns them, now if they are here and in their list if they are not. */
export function tell(wid: string, userIds: Iterable<number>, kind: string, data: Record<string, string>, link: string, except = 0) {
  for (const id of new Set(userIds)) {
    if (id === except) continue
    run('INSERT INTO notifications(wid,user_id,kind,data,link,at) VALUES(?,?,?,?,?,?)', wid, id, kind, JSON.stringify(data), link, Date.now())
    run('DELETE FROM notifications WHERE wid=? AND user_id=? AND id NOT IN (SELECT id FROM notifications WHERE wid=? AND user_id=? ORDER BY id DESC LIMIT 100)', wid, id, wid, id)
    for (const c of inside(wid)) if (c.userId === id) c.send('notify', {})
  }
}

export function liveRoutes(ws: Hono<Env>) {
  ws.get('/events', (c) => {
    const wid = c.get('w').id, me = c.get('me'), id = newId()
    c.header('X-Accel-Buffering', 'no')
    return streamSSE(c, async (stream) => {
      let open = true
      const client: Client = { id, wid, userId: me.id, seesStaff: me.perms.has('staff.view'), at: '', send: (event, data) => { if (open) stream.writeSSE({ event, data: JSON.stringify(data) }).catch(() => { open = false }) } }
      stream.onAbort(() => { open = false })
      clients.set(id, client)
      client.send('hello', { id })
      presence(wid)
      while (open) {
        await stream.sleep(20_000)
        // Someone who lost their access, or signed out, stops listening.
        const user = currentUser(c), row = get('SELECT * FROM workspaces WHERE id=?', wid)
        if (!user || !row || !membership(readWorkspace(row), user).perms.has('access')) break
        client.send('ping', {})
      }
      open = false
      clients.delete(id)
      presence(wid)
    })
  })
  ws.post('/here', async (c) => {
    const { id, at } = await c.req.json(), client = clients.get(String(id))
    if (client && client.userId === c.get('me').id && client.wid === c.get('w').id) { client.at = String(at ?? '').slice(0, 60); presence(client.wid) }
    return c.json({ ok: true })
  })
}
export const closeAll = () => { for (const c of clients.values()) c.send('bye', {}) }
