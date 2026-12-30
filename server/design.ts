// Design files: the look, the menu and the canvases of a company in one JSON file, pictures and fonts included.
import type { Hono } from 'hono'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { type Block, type Collection, type Page } from '../shared/types.ts'
import { all, get, newId, run, tx, UPLOAD_DIR } from './db.ts'
import { blocks, fail, fields, icon, list, nav, pageLook, str, theme } from './input.ts'
import { audit, need, readNav, type Env } from './workspace.ts'

const FORMAT = 'baseplate-design', LIMIT = 30_000_000
/** Blocks that point to private things of one company travel without them. */
const portable = (b: Block): Block => (b.type === 'form' || b.type === 'button' || b.type === 'image' || b.type === 'icon' ? { ...b, props: Object.fromEntries(Object.entries(b.props).filter(([k, v]) => k !== 'formId' && !(k === 'href' && String(v).startsWith('page:')))) } : b)

export function kind(bytes: Buffer): string {
  const h = bytes.subarray(0, 12).toString('hex')
  return h.startsWith('89504e47') ? 'png' : h.startsWith('ffd8ff') ? 'jpg' : h.startsWith('47494638') ? 'gif' : h.startsWith('52494646') && h.endsWith('57454250') ? 'webp'
    : h.startsWith('774f4632') ? 'woff2' : h.startsWith('774f4646') ? 'woff' : h.startsWith('4f54544f') ? 'otf' : h.startsWith('00010000') || h.startsWith('74727565') ? 'ttf' : ''
}

export function designRoutes(ws: Hono<Env>, freeSlug: (wid: string, name: string) => string) {
  ws.get('/design', (c) => {
    need(c, 'design'); need(c, 'look')
    const w = c.get('w'), pages = all('SELECT * FROM pages WHERE wid=? ORDER BY position', w.id), lists = new Map(all('SELECT * FROM collections WHERE wid=?', w.id).map((x) => [x.id, x]))
    const used = new Set<string>()
    const out = { format: FORMAT, version: 1, name: w.name, theme: { ...w.theme, css: '' }, nav: { style: readNav(get('SELECT * FROM workspaces WHERE id=?', w.id)).style },
      fonts: w.fonts.map((f) => ({ id: f.id, name: f.name, url: f.url })),
      lists: [] as { id: string; name: string; fields: Collection['fields']; voting: boolean }[],
      pages: pages.map((p) => { const b = (JSON.parse(p.blocks) as Block[]).map(portable); for (const x of b) if (lists.has(x.props.collectionId)) used.add(x.props.collectionId); return { name: p.name, icon: p.icon, template: p.template, blocks: b, look: JSON.parse(p.look) } }), files: {} as Record<string, string> }
    out.lists = [...used].map((id) => { const x = lists.get(id); return { id, name: x.name, fields: JSON.parse(x.fields), voting: !!x.voting } })
    let size = 0
    for (const url of new Set(JSON.stringify(out).match(/\/uploads\/[\w.-]+/g) ?? [])) {
      const file = join(UPLOAD_DIR, basename(url))
      if (!existsSync(file)) continue
      const bytes = readFileSync(file)
      if ((size += bytes.length) > LIMIT) fail('The images are too big to fit in one file. 30 MB at most.')
      out.files[url] = bytes.toString('base64')
    }
    return c.json(out)
  })

  ws.post('/design', async (c) => {
    need(c, 'design'); need(c, 'look')
    const v = await c.req.json(), d = v.design, w = c.get('w')
    if (d?.format !== FORMAT) return fail('That file is not a Baseplate design.')
    if (!v.look && !v.pages?.length) fail('Choose what to bring.')
    // Only the files that are really used, checked by their content like any other upload.
    const wanted = JSON.stringify({ t: v.look ? [d.theme, d.nav, d.fonts] : 0, p: v.pages?.map((i: number) => d.pages?.[i]) }), swap = new Map<string, string>(), saved: { url: string; ext: string; bytes: Buffer }[] = []
    let size = 0
    for (const [url, data] of Object.entries(d.files ?? {})) {
      if (typeof data !== 'string' || !/^\/uploads\/[\w.-]+$/.test(url) || !wanted.includes(url)) continue
      const bytes = Buffer.from(data, 'base64'), ext = kind(bytes)
      if ((size += bytes.length) > LIMIT) fail('The images are too big to fit in one file. 30 MB at most.')
      if (!ext) continue
      const name = `${randomBytes(12).toString('hex')}.${ext}`
      swap.set(url, `/uploads/${name}`); saved.push({ url: `/uploads/${name}`, ext, bytes })
    }
    const move = <T>(x: T): T => JSON.parse(JSON.stringify(x ?? null).replace(/\/uploads\/[\w.-]+/g, (u) => swap.get(u) ?? ''))
    const fontIds = new Map<string, string>()
    for (const f of list(d.fonts ?? [], 'Fonts', 60)) if (swap.has(f?.url)) fontIds.set('custom:' + f.id, 'custom:' + newId())
    const font = <T>(x: T): T => JSON.parse(JSON.stringify(x ?? null).replace(/"custom:[\w-]+"/g, (k) => JSON.stringify(fontIds.get(JSON.parse(k)) ?? 'onest')))
    for (const f of saved) writeFileSync(join(UPLOAD_DIR, basename(f.url)), f.bytes)
    tx(() => {
      for (const f of saved) if (['png', 'jpg', 'gif', 'webp'].includes(f.ext)) run('INSERT INTO media VALUES(?,?,?,?,?,?)', newId(), w.id, 'image', str(d.name ?? 'Design', 'Name', 60), f.url, Date.now())
      for (const f of d.fonts ?? []) { const id = fontIds.get('custom:' + f.id); if (id) run('INSERT INTO media VALUES(?,?,?,?,?,?)', id.slice(7), w.id, 'font', str(f.name, 'Name', 80), swap.get(f.url)!, Date.now()) }
      if (v.look) {
        const t = theme(font(move(d.theme)))
        run('UPDATE workspaces SET theme=? WHERE id=?', JSON.stringify({ ...t, css: w.theme.css }), w.id)
        const now = readNav(get('SELECT * FROM workspaces WHERE id=?', w.id))
        run('UPDATE workspaces SET nav=? WHERE id=?', JSON.stringify(nav({ items: now.items, style: font(move(d.nav?.style)) ?? now.style }, now.items.map((i) => i.pageId ?? ''))), w.id)
      }
      const listIds = new Map<string, string>()
      for (const i of list(v.pages ?? [], 'Sections', 40)) {
        const p: Page = d.pages?.[i] ?? fail('That section no longer exists.', 404)
        const own = blocks(font(move(p.blocks))).map((b) => {
          const from = b.props.collectionId, src = from && (d.lists ?? []).find((x: any) => x.id === from)
          if (!from) return b
          if (src && !listIds.has(from)) { const id = newId(); listIds.set(from, id); run('INSERT INTO collections(id,wid,name,fields,voting) VALUES(?,?,?,?,?)', id, w.id, str(src.name, 'Name', 60), JSON.stringify(fields(src.fields)), +!!src.voting) }
          return { ...b, props: { ...b.props, collectionId: listIds.get(from) ?? '' } }
        })
        const name = str(p.name, 'Name', 40), pos = (get('SELECT MAX(position) p FROM pages WHERE wid=?', w.id)?.p ?? -1) + 1
        run('INSERT INTO pages(id,wid,slug,name,icon,template,position,blocks,look) VALUES(?,?,?,?,?,?,?,?,?)', newId(), w.id, freeSlug(w.id, name), name, icon(move(p.icon) || 'Shapes'), str(p.template ?? 'custom', 'Section', 40), pos, JSON.stringify(own), JSON.stringify(pageLook(move(p.look))))
      }
    })
    audit(c, 'Brought a design', String(d.name ?? ''))
    return c.json({ ok: true })
  })
}
