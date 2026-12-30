// Docs and policies: folders, texts, links to other places, and signatures.
import type { Hono } from 'hono'
import type { Audience } from '../shared/types.ts'
import { fits } from './access.ts'
import { limit } from './auth.ts'
import { all, get, newId, run, tx } from './db.ts'
import { color, fail, ids, oneOf, safeUrl, str } from './input.ts'
import { tell } from './live.ts'
import { allowed, audit, can, need, staff, type Ctx, type Env } from './workspace.ts'

const person = (r: any) => ({ id: r.user_id, username: r.username, displayName: r.display_name, avatar: r.avatar })
const kindOf = (v: unknown) => oneOf(v, ['doc', 'policy'], 'Kind')

// ---------- Who can see what ----------
type Banner = { kind: 'color' | 'image'; image: string; text: string }
type Folder = { banner: Banner | null;  id: string; kind: string; name: string; color: string; roles: Audience; parentId: string }
export const folders = (wid: string) => new Map(all('SELECT * FROM doc_folders WHERE wid=? ORDER BY name COLLATE NOCASE', wid).map((r): [string, Folder] => [r.id, { id: r.id, kind: r.kind, name: r.name, color: r.color, roles: JSON.parse(r.roles), parentId: r.parent_id, banner: r.banner ? JSON.parse(r.banner) : null }]))
/** Every audience someone has to be in: the one of the document and the ones of the folders it is inside. */
export function audiences(tree: Map<string, Folder>, roles: Audience, folderId: string): Audience[] {
  const out = [roles], seen = new Set<string>()
  for (let f = tree.get(folderId); f && !seen.has(f.id); f = tree.get(f.parentId)) { seen.add(f.id); out.push(f.roles) }
  return out
}
/** The first words of a document, without its formatting, for its picture in the grid. */
const excerpt = (md: string) => md.slice(0, 900).replace(/```[\s\S]*?(```|$)|!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[ \t]*(#{1,6}|>|[-*+]|\d+[.)])[ \t]+/gm, '').replace(/[*_`~|]/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 260)
export const inAll = (tokens: string[], list: Audience[]) => list.every((a) => fits(tokens, a))
const sees = (c: Ctx, tree: Map<string, Folder>, r: { roles: string; folder_id: string }) => can(c, 'docs.manage') || audiences(tree, JSON.parse(r.roles), r.folder_id).every((a) => allowed(c, a))

export function searchDocs(c: Ctx, like: string) {
  if (!can(c, 'docs.view')) return []
  const tree = folders(c.get('w').id)
  return all("SELECT id, kind, title, url, roles, folder_id FROM docs WHERE wid=? AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\') ORDER BY title LIKE ? ESCAPE '\\' DESC, title LIMIT 20", c.get('w').id, like, like, like)
    .filter((d) => sees(c, tree, d)).slice(0, 5).map((d) => ({ id: d.id, kind: d.kind, title: d.title, url: d.url }))
}
/** How many people have signed each policy. */
export function signatures(c: Ctx) {
  const w = c.get('w'), team = staff(w.id).filter((p) => p.can('docs.view')), tree = folders(w.id)
  return all("SELECT id, title, roles, folder_id, version FROM docs WHERE wid=? AND kind='policy' ORDER BY title", w.id).map((d) => {
    const who = audiences(tree, JSON.parse(d.roles), d.folder_id), due = team.filter((p) => inAll(p.tokens, who)), done = new Set(all('SELECT user_id FROM signatures WHERE doc_id=? AND version=?', d.id, d.version).map((s) => s.user_id))
    return { id: d.id, title: d.title, total: due.length, done: due.filter((p) => done.has(p.id)).length }
  })
}

export function docRoutes(ws: Hono<Env>) {
  // ---------- Folders ----------
  ws.get('/doc-folders', (c) => {
    need(c, 'docs.view')
    const kind = kindOf(c.req.query('kind')), tree = folders(c.get('w').id)
    return c.json([...tree.values()].filter((f) => f.kind === kind && (can(c, 'docs.manage') || audiences(tree, [], f.id).every((a) => allowed(c, a)))))
  })
  const folderInput = (c: Ctx, v: any, id = '') => {
    const kind = kindOf(v.kind), tree = folders(c.get('w').id), parentId = str(v.parentId ?? '', 'Folder', 40, 0)
    if (parentId && tree.get(parentId)?.kind !== kind) fail('That folder no longer exists.', 404)
    // A folder can't end up inside itself.
    let depth = 1
    for (let f = tree.get(parentId); f; f = tree.get(f.parentId)) { if (f.id === id) fail('A folder can not go inside itself.'); if (++depth > 6) fail('That is too many folders inside each other.') }
    const banner: Banner | null = v.banner ? { kind: oneOf(v.banner.kind, ['color', 'image'] as const, 'Banner'), image: safeUrl(v.banner.image), text: str(v.banner.text ?? '', 'Text', 200, 0) } : null
    if (banner?.kind === 'image' && !banner.image) fail('Choose an image for the banner.')
    return [kind, str(v.name, 'Name', 60), color(v.color), JSON.stringify(ids(v.roles)), parentId, banner ? JSON.stringify(banner) : ''] as const
  }
  ws.post('/doc-folders', async (c) => {
    need(c, 'docs.manage')
    const v = folderInput(c, await c.req.json()), id = newId()
    if (get('SELECT COUNT(*) n FROM doc_folders WHERE wid=?', c.get('w').id)!.n >= 200) fail('There are too many folders.')
    run('INSERT INTO doc_folders(kind,name,color,roles,parent_id,banner,id,wid) VALUES(?,?,?,?,?,?,?,?)', ...v, id, c.get('w').id)
    audit(c, 'Created a folder', v[1])
    return c.json({ id })
  })
  ws.put('/doc-folders/:id', async (c) => {
    need(c, 'docs.manage')
    const id = c.req.param('id'), v = folderInput(c, await c.req.json(), id)
    if (!run('UPDATE doc_folders SET name=?,color=?,roles=?,parent_id=?,banner=? WHERE id=? AND wid=? AND kind=?', v[1], v[2], v[3], v[4], v[5], id, c.get('w').id, v[0]).changes) fail('That folder no longer exists.', 404)
    audit(c, 'Edited a folder', v[1])
    return c.json({ id })
  })
  ws.delete('/doc-folders/:id', (c) => {
    need(c, 'docs.manage')
    const id = c.req.param('id'), wid = c.get('w').id
    // What is inside could become visible to more people, so someone has to decide where it goes first.
    if (get('SELECT 1 FROM docs WHERE wid=? AND folder_id=? UNION SELECT 1 FROM doc_folders WHERE wid=? AND parent_id=?', wid, id, wid, id)) fail('Move or delete what is inside first.', 409)
    run('DELETE FROM doc_folders WHERE id=? AND wid=?', id, wid)
    audit(c, 'Deleted a folder')
    return c.json({ ok: true })
  })

  // ---------- Documents ----------
  const DOC = 'SELECT d.*, u.username, u.display_name, u.avatar FROM docs d JOIN users u ON u.id=d.user_id WHERE wid=? '
  const shape = (r: any) => ({ id: r.id, kind: r.kind, title: r.title, url: r.url, folderId: r.folder_id, roles: JSON.parse(r.roles) as string[], version: r.version, at: r.at, author: person(r) })
  ws.get('/docs', (c) => {
    need(c, 'docs.view')
    const signed = new Map(all('SELECT doc_id, version FROM signatures WHERE user_id=?', c.get('me').id).map((r) => [r.doc_id, r.version])), tree = folders(c.get('w').id)
    return c.json(all(DOC + 'AND kind=? ORDER BY title COLLATE NOCASE', c.get('w').id, kindOf(c.req.query('kind'))).filter((r) => sees(c, tree, r)).map((r) => ({ ...shape(r), excerpt: excerpt(r.body), signed: signed.get(r.id) === r.version })))
  })
  const readable = (c: Ctx) => {
    need(c, 'docs.view')
    const r = get(DOC + 'AND d.id=?', c.get('w').id, c.req.param('id') ?? '')
    return r && sees(c, folders(c.get('w').id), r) ? r : fail('That document does not exist.', 404)
  }
  ws.get('/docs/:id/pdf', async (c) => {
    const r = readable(c), w = c.get('w')
    limit(c, 'pdf', 20)
    const { documentPdf } = await import('./pdf.ts'), day = new Intl.DateTimeFormat(w.language, { timeZone: w.timezone, dateStyle: 'long' }).format(r.at)
    const pdf = await documentPdf({ title: r.title, body: r.body, url: r.url, by: `${r.display_name}, ${day}`, company: w.name, logo: w.theme.logo, accent: w.theme.accent, language: w.language })
    const name = r.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'document'
    return c.body(new Uint8Array(pdf), 200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (x) => '%' + x.charCodeAt(0).toString(16).toUpperCase())}.pdf` })
  })
  ws.get('/docs/:id', (c) => {
    const tree = folders(c.get('w').id), r = readable(c)
    const d = shape(r), sig = all('SELECT s.*, u.username, u.display_name, u.avatar FROM signatures s JOIN users u ON u.id=s.user_id WHERE doc_id=? AND version=?', d.id, d.version), who = audiences(tree, d.roles, d.folderId)
    const due = d.kind === 'policy' && can(c, 'docs.signatures') ? staff(c.get('w').id).filter((p) => inAll(p.tokens, who)) : null
    return c.json({ ...d, body: r.body, signed: sig.some((s) => s.user_id === c.get('me').id),
      signatures: due && { done: sig.map((s) => ({ person: person(s), at: s.at })), missing: due.filter((p) => !sig.some((s) => s.user_id === p.id)).map(({ id, username, displayName, avatar }) => ({ id, username, displayName, avatar })) } })
  })
  const input = (c: Ctx, v: any) => {
    const kind = kindOf(v.kind), folder = str(v.folderId ?? '', 'Folder', 40, 0), typed = str(v.url ?? '', 'Link', 900, 0).trim()
    // People paste addresses without the https:// in front.
    const url = typed && safeUrl(/^[a-z][a-z0-9+.-]*:|^\//i.test(typed) ? typed : 'https://' + typed)
    if (typed && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) fail('That link is not valid. It has to be the address of a web page.')
    if (folder && folders(c.get('w').id).get(folder)?.kind !== kind) fail('That folder no longer exists.', 404)
    return { kind, title: str(v.title, 'Title', 120), body: str(v.body ?? '', 'Text', 100_000, url ? 0 : 1), roles: ids(v.roles), url, folder }
  }
  /** Everyone who has to sign a policy hears about it. */
  const toSign = (c: Ctx, id: string, d: ReturnType<typeof input>) => {
    if (d.kind !== 'policy') return
    const w = c.get('w'), who = audiences(folders(w.id), d.roles, d.folder)
    tell(w.id, staff(w.id).filter((p) => p.can('docs.view') && inAll(p.tokens, who)).map((p) => p.id), 'policy', { title: d.title }, 'doc:' + id, c.get('me').id)
  }
  ws.post('/docs', async (c) => {
    need(c, 'docs.manage')
    const d = input(c, await c.req.json()), id = newId()
    run('INSERT INTO docs(id,wid,kind,title,body,roles,url,folder_id,user_id,at) VALUES(?,?,?,?,?,?,?,?,?,?)', id, c.get('w').id, d.kind, d.title, d.body, JSON.stringify(d.roles), d.url, d.folder, c.get('me').id, Date.now())
    audit(c, 'Wrote a document', d.title); toSign(c, id, d)
    return c.json({ id })
  })
  /** Saves a document and keeps how it was. Moving it or changing who reads it is not a new version. */
  const update = (c: Ctx, id: string, d: Pick<ReturnType<typeof input>, 'kind' | 'title' | 'body' | 'roles' | 'url' | 'folder'>) => {
    const wid = c.get('w').id, old = get('SELECT title, body, url, user_id, at FROM docs WHERE id=? AND wid=?', id, wid) ?? fail('That document does not exist.', 404)
    // A new text, or a link to somewhere else, needs new signatures. Moving it to another folder does not.
    const fresh = old.body !== d.body || old.url !== d.url, other = fresh || old.title !== d.title
    tx(() => {
      if (other) {
        run('INSERT INTO doc_versions(id,doc_id,title,body,url,user_id,at) VALUES(?,?,?,?,?,?,?)', newId(), id, old.title, old.body, old.url, old.user_id, old.at)
        run('DELETE FROM doc_versions WHERE doc_id=? AND id NOT IN (SELECT id FROM doc_versions WHERE doc_id=? ORDER BY at DESC, rowid DESC LIMIT 60)', id, id)
      }
      run('UPDATE docs SET version=version+?, kind=?,title=?,body=?,roles=?,url=?,folder_id=? WHERE id=? AND wid=?', +fresh, d.kind, d.title, d.body, JSON.stringify(d.roles), d.url, d.folder, id, wid)
      if (other) run('UPDATE docs SET user_id=?, at=? WHERE id=?', c.get('me').id, Date.now(), id)
    })
    return fresh
  }
  ws.put('/docs/:id', async (c) => {
    need(c, 'docs.manage')
    const d = input(c, await c.req.json()), id = c.req.param('id')
    if (update(c, id, d)) toSign(c, id, d)
    audit(c, 'Edited a document', d.title)
    return c.json({ id })
  })
  /** Every version, newest first. The first one is how it is now. */
  ws.get('/docs/:id/versions', (c) => {
    need(c, 'docs.manage')
    const id = c.req.param('id'), wid = c.get('w').id
    return c.json(all(`SELECT v.*, u.username, u.display_name, u.avatar FROM (SELECT '' id, title, body, url, user_id, at, 1 now, 0 r FROM docs WHERE id=? AND wid=? UNION ALL SELECT x.id, x.title, x.body, x.url, x.user_id, x.at, 0, x.rowid FROM doc_versions x JOIN docs d ON d.id=x.doc_id WHERE x.doc_id=? AND d.wid=?) v JOIN users u ON u.id=v.user_id ORDER BY now DESC, at DESC, r DESC`, id, wid, id, wid)
      .map((r) => ({ id: r.id, title: r.title, body: r.body, url: r.url, at: r.at, person: person(r) })))
  })
  ws.post('/docs/:id/versions/:vid', (c) => {
    need(c, 'docs.manage')
    const id = c.req.param('id'), r = get('SELECT * FROM docs WHERE id=? AND wid=?', id, c.get('w').id) ?? fail('That document does not exist.', 404), v = get('SELECT * FROM doc_versions WHERE id=? AND doc_id=?', c.req.param('vid'), id) ?? fail('That version no longer exists.', 404)
    const d = { kind: r.kind, title: v.title, body: v.body, url: v.url, roles: JSON.parse(r.roles), folder: r.folder_id }
    if (update(c, id, d)) toSign(c, id, d as ReturnType<typeof input>)
    audit(c, 'Brought back a version of a document', v.title)
    return c.json({ ok: true })
  })
  ws.delete('/docs/:id', (c) => { need(c, 'docs.manage'); run('DELETE FROM docs WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id); audit(c, 'Deleted a document'); return c.json({ ok: true }) })
  ws.post('/docs/:id/sign', async (c) => {
    need(c, 'docs.view')
    const d = get("SELECT version, roles, folder_id FROM docs WHERE id=? AND wid=? AND kind='policy'", c.req.param('id'), c.get('w').id)
    if (!d || !sees(c, folders(c.get('w').id), d)) return fail('That document does not exist.', 404)
    if ((await c.req.json()).version !== d.version) fail('The text changed while you were reading. Open it again.', 409)
    run('INSERT INTO signatures VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET version=excluded.version, at=excluded.at', c.req.param('id'), c.get('me').id, d.version, Date.now())
    return c.json({ ok: true })
  })
}
