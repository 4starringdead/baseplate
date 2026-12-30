import { Hono } from 'hono'
import { randomBytes } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { DEFAULT_THEME, LIST_BLOCKS, PERM_KEYS, type Block, type Collection, type CollectionField, type Page, type Limits, type Perm, type Quota, type Team, type SessionType } from '../shared/types.ts'
import { fits, readBook, readRoles, readRules, readTeams, resolve } from './access.ts'
import { designRoutes, kind as fileKind } from './design.ts'
import { publicForms, staffForms } from './forms.ts'
import { changed, liveRoutes, online, tell } from './live.ts'
import { templateFor } from '../shared/templates.ts'
import { all, DEMO, get, NEW_DEMO, newId, run, seal, sha, tx, UPLOAD_DIR } from './db.ts'
import { auth, currentUser, limit, needsOwner, profileKey, savePerson } from './auth.ts'
import { blocks, color, date, fail, fields, icon, ids, int, list, nav, oneOf, pageLook, record, safeUrl, signIn, str, theme, words } from './input.ts'
import { courseRoutes } from './courses.ts'
import { departmentRoutes, headOf, leadersOf, leads } from './departments.ts'
import { automationRoutes, wake } from './automations.ts'
import { reportRoutes } from './report.ts'
import { demo, demoPeople } from './company.ts'
import { taskRoutes } from './tasks.ts'
import { peopleRoutes } from './people.ts'
import { canPropose, canSanction, disciplineRoutes } from './discipline.ts'
import { docRoutes, searchDocs } from './docs.ts'
import { miniExtra, miniRoutes, miniText } from './mini.ts'
import { anyone, card, keepOutsider, outsideRoutes } from './outside.ts'
import { promotionRoutes, trackRanks } from './promotion.ts'
import { trackerIngest, trackerRoutes } from './tracker.ts'
import { connected, restoreRoutes, rules, storageFails, storageOf, storageRoutes } from './storage.ts'
import { widgetRoutes } from './widgets.ts'
import { localDay, localMidnight, period, validTimezone } from './time.ts'
import * as roblox from './roblox.ts'
import { allowed, audit, can, chosen, membership, need, notify, readWorkspace, saveRoles, secrets, staff, sync, syncSoon, withWorkspace, type Ctx, type Env } from './workspace.ts'

export const api = new Hono()
api.route('/auth', auth)
api.route('/demo', demo)
api.route('/forms', publicForms)
restoreRoutes(api)

const person = (r: any) => ({ id: r.user_id ?? r.id, username: r.username, displayName: r.display_name, avatar: r.avatar })
const DAY = 86400_000
const brief = ({ id, username, displayName, avatar }: { id: number; username: string; displayName: string; avatar: string }) => ({ id, username, displayName, avatar })

// ---------- Before entering a company ----------
api.get('/boot', (c) => {
  const user = currentUser(c)
  const front = all('SELECT * FROM workspaces ORDER BY created_at').map(readWorkspace).find((w) => w.signIn.on)
  return c.json({
    brand: front ? { name: front.name, theme: { ...front.theme, css: '' }, fonts: front.fonts, signIn: front.signIn, language: front.language } : null,
    demo: DEMO, newDemo: NEW_DEMO, needsOwner: needsOwner(), oauth: roblox.oauthEnabled(), phrase: !!profileKey(), user,
    workspaces: user ? all('SELECT * FROM workspaces ORDER BY created_at').map(readWorkspace)
      .filter((w) => { const m = membership(w, user); return m.perms.has('access') || !!m.suspended }).map((w) => ({ id: w.id, name: w.name, logo: w.theme.logo, accent: w.theme.accent })) : [],
  })
})

api.get('/group/:id', async (c) => {
  if (!currentUser(c)?.instanceOwner) fail('Only the owner of this install can create companies.', 403)
  const id = String(int(c.req.param('id'), 'Group ID', 1, Number.MAX_SAFE_INTEGER))
  if (DEMO) return c.json({ id, name: 'Demo group', memberCount: 1284, icon: '' })
  return c.json({ ...(await roblox.groupInfo(id)), icon: await roblox.groupIcon(id) })
})

api.post('/workspaces', async (c) => {
  const user = currentUser(c)
  if (!user?.instanceOwner) return fail('Only the owner of this install can create companies.', 403)
  const v = await c.req.json()
  const groupId = String(int(v.groupId, 'Group ID', 1, Number.MAX_SAFE_INTEGER))
  const tz = validTimezone(v.timezone) ? v.timezone : 'UTC'
  const name = str(v.name, 'Name', 60)
  const language = oneOf(v.language, ['en', 'es'], 'Language')
  const roles = DEMO ? demoRoles() : await roblox.groupRoles(groupId)
  const mine = DEMO ? [] : await roblox.userRoles(user.id, groupId).catch(() => [])
  const id = newId()
  const fill = DEMO ? (await import('./demo.ts')).fill : null
  tx(() => {
    run('INSERT INTO workspaces(id,name,group_id,language,timezone,theme,setup_step,owner_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)', id, name, groupId, language, tz,
      JSON.stringify(theme({ ...DEFAULT_THEME, ...v.theme })), DEMO ? 'look' : 'database', user.id, Date.now())
    saveRoles(id, roles)
    run('INSERT INTO members VALUES(?,?,?)', id, user.id, JSON.stringify(mine))
    run('INSERT INTO session_types VALUES(?,?,?,?,?)', newId(), id, language === 'es' ? 'Entrenamiento' : 'Training', '#287F47', JSON.stringify([{ name: language === 'es' ? 'Entrenador' : 'Trainer', count: 2 }, { name: language === 'es' ? 'Asistente' : 'Attendee', count: 10 }]))
    fill?.(id, roles.map((r) => r.id), v.owner ? str(v.owner, 'Your name', 40) : '')
  })
  return c.json({ id })
})
const demoRoles = () => [['Member', 1], ['Trainee', 10], ['Staff', 50], ['Supervisor', 100], ['Manager', 200], ['Owner', 255]].map(([name, rank], i) => ({ id: String(1000 + i), name: name as string, rank: rank as number, memberCount: [1190, 41, 32, 14, 6, 1][i] }))

trackerIngest(api)

// ---------- Inside a company ----------
const ws = new Hono<Env>()
ws.use('*', withWorkspace)
ws.use('*', async (c, next) => {
  if (rules.required && c.req.method !== 'GET' && !['storage', 'here', 'notifications'].includes(c.req.path.split('/')[4] ?? '') && !connected(c.get('w').id)) fail('The owner has to connect a database first.', 403)
  await next()
})
// Every change is announced to the other people who have the dashboard open.
ws.use('*', async (c, next) => {
  await next()
  const topic = c.req.path.split('/')[4] ?? ''
  if (c.req.method !== 'GET' && c.res.ok && !['here', 'notifications', 'upload'].includes(topic)) { changed(c.get('w').id, topic || 'workspace', c.req.header('x-client')); wake(c.get('w').id) }
})

const readPage = (r: any): Page => ({ id: r.id, slug: r.slug, name: r.name, icon: r.icon, template: r.template, roles: JSON.parse(r.roles), hidden: !!r.hidden, position: r.position, blocks: JSON.parse(r.blocks), look: JSON.parse(r.look), editors: JSON.parse(r.editors), rev: r.rev })
const readCollection = (r: any): Collection => ({ id: r.id, name: r.name, fields: JSON.parse(r.fields), voting: !!r.voting, viewRoles: JSON.parse(r.view_roles), addRoles: JSON.parse(r.add_roles), manageRoles: JSON.parse(r.manage_roles) })

storageRoutes(ws)
ws.get('/', (c) => {
  const w = c.get('w'), me = c.get('me')
  const pages = all('SELECT * FROM pages WHERE wid=? ORDER BY position', w.id).map(readPage).map((p) => { const canEdit = can(c, 'design') || chosen(c, p.editors); return { ...p, canEdit, blocks: canEdit ? p.blocks : p.blocks.filter((b) => !b.hidden) } }).filter((p) => p.canEdit || (!p.hidden && allowed(c, p.roles)))
  return c.json({
    ...w, pages, storage: { kind: storageOf(w.id), required: rules.required, failing: me.isOwner && storageFails(w.id) },
    me: { ...me, perms: [...me.perms], heads: headOf(c), leads: headOf(c).length > 0 || !!get("SELECT 1 FROM person_info WHERE wid=? AND json_extract(info,'$.data.manager')=?", w.id, me.id) },
    roles: readRoles(w.id).map((r) => (can(c, 'permissions') ? r : { ...r, perms: [], limits: {} })), teams: readTeams(w.id).map((t) => ({ id: t.id, name: t.name, color: t.color })),
    collections: all('SELECT * FROM collections WHERE wid=?', w.id).map(readCollection).filter((x) => can(c, 'lists') || allowed(c, x.viewRoles)),
    sessionTypes: all('SELECT * FROM session_types WHERE wid=? ORDER BY name', w.id).map((r): SessionType => ({ id: r.id, name: r.name, color: r.color, slots: JSON.parse(r.slots) })),
  })
})

ws.patch('/', async (c) => {
  const v = await c.req.json(), w = c.get('w')
  if (v.theme || v.words !== undefined) need(c, 'look')
  if (v.name !== undefined || v.language !== undefined || v.timezone !== undefined) need(c, 'company')
  if (v.setupStep !== undefined) need(c, 'admin')
  if (v.theme) {
    const t = theme(v.theme)
    if (t.css !== w.theme.css && !c.get('me').isOwner) fail('Only the owner can change the custom CSS.', 403)
    run('UPDATE workspaces SET theme=? WHERE id=?', JSON.stringify(t), w.id)
  }
  if (v.name !== undefined) run('UPDATE workspaces SET name=? WHERE id=?', str(v.name, 'Name', 60), w.id)
  if (v.language !== undefined) run('UPDATE workspaces SET language=? WHERE id=?', oneOf(v.language, ['en', 'es'], 'Language'), w.id)
  if (v.timezone !== undefined) run('UPDATE workspaces SET timezone=? WHERE id=?', validTimezone(v.timezone) ? v.timezone : fail('That time zone does not exist.'), w.id)
  if (v.words !== undefined) run('UPDATE workspaces SET words=? WHERE id=?', JSON.stringify(words(v.words)), w.id)
  if (v.signIn !== undefined) {
    if (!currentUser(c)?.instanceOwner) fail('Only the owner of this install can change the sign-in page.', 403)
    const s = signIn(v.signIn)
    if (s.on) for (const o of all('SELECT id, sign_in FROM workspaces WHERE id<>?', w.id)) run('UPDATE workspaces SET sign_in=? WHERE id=?', JSON.stringify({ ...JSON.parse(o.sign_in), on: false }), o.id)
    run('UPDATE workspaces SET sign_in=? WHERE id=?', JSON.stringify(s), w.id)
  }
  if (v.setupStep !== undefined) run('UPDATE workspaces SET setup_step=? WHERE id=?', v.setupStep === null ? null : str(v.setupStep, 'Step', 60), w.id)
  audit(c, 'Edited the workspace', Object.keys(v).filter((k) => k !== 'setupStep').join(', '))
  return c.json({ ok: true })
})
ws.delete('/', async (c) => {
  if (!c.get('me').isOwner) fail('Only the owner can delete the company.', 403)
  if ((await c.req.json()).name !== c.get('w').name) fail('The name does not match.')
  run('DELETE FROM workspaces WHERE id=?', c.get('w').id)
  return c.json({ ok: true })
})

/** Whoever designs something can use the company's pictures. */
const designs = (c: Ctx) => can(c, 'design') || can(c, 'look') || can(c, 'forms.manage') || all('SELECT editors FROM pages WHERE wid=?', c.get('w').id).some((p) => chosen(c, JSON.parse(p.editors)))
ws.post('/upload', async (c) => {
  if (!can(c, 'wall.post') && !can(c, 'docs.manage') && !can(c, 'courses.manage') && !designs(c)) need(c, 'design')
  limit(c, 'upload', 30)
  const { file, kind } = await c.req.parseBody()
  if (!(file instanceof File)) return fail('Choose a file.')
  if (file.size > 10_000_000) fail('The file is too big. 10 MB at most.')
  const bytes = Buffer.from(await file.arrayBuffer())
  const ext = fileKind(bytes), isFont = ['woff2', 'woff', 'otf', 'ttf'].includes(ext)
  if (kind === 'font') { need(c, 'look'); if (!isFont) fail('Use a WOFF2, WOFF, TTF or OTF font.') }
  else if (!ext || isFont) fail('Use a PNG, JPG, GIF or WebP image.')
  const name = `${randomBytes(12).toString('hex')}.${ext}`, url = `/uploads/${name}`, id = newId()
  writeFileSync(join(UPLOAD_DIR, name), bytes)
  // Pictures sent by people who only write posts don't fill the company's library.
  if (designs(c)) run('INSERT INTO media VALUES(?,?,?,?,?,?)', id, c.get('w').id, kind === 'font' ? 'font' : 'image', file.name.replace(/\.\w+$/, '').slice(0, 80) || 'File', url, Date.now())
  return c.json({ id, url })
})
ws.get('/media', (c) => { if (!designs(c)) need(c, 'design'); return c.json(all("SELECT id, name, url FROM media WHERE wid=? AND kind='image' ORDER BY at DESC LIMIT 500", c.get('w').id)) })
ws.patch('/media/:id', async (c) => { need(c, 'look'); run('UPDATE media SET name=? WHERE id=? AND wid=?', str((await c.req.json()).name, 'Name', 80), c.req.param('id'), c.get('w').id); return c.json({ ok: true }) })
ws.delete('/media/:id', (c) => {
  if (!can(c, 'look')) need(c, 'design')
  const m = get('SELECT url FROM media WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id)
  if (m) { run('DELETE FROM media WHERE id=?', c.req.param('id')); rmSync(join(UPLOAD_DIR, basename(m.url)), { force: true }); audit(c, 'Deleted a file') }
  return c.json({ ok: true })
})
ws.put('/nav', async (c) => {
  need(c, 'design')
  const w = c.get('w'), n = nav(await c.req.json(), all('SELECT id FROM pages WHERE wid=?', w.id).map((p) => p.id))
  const shown = n.items.filter((i) => i.kind === 'page').map((i) => i.pageId!)
  if (!shown.length) fail('Leave at least one section in the menu.')
  tx(() => {
    run('UPDATE workspaces SET nav=? WHERE id=?', JSON.stringify(n), w.id)
    // The menu decides which sections are visible and in what order.
    const rest = all('SELECT id FROM pages WHERE wid=? ORDER BY position', w.id).map((p) => p.id as string).filter((id) => !shown.includes(id))
    ;[...shown, ...rest].forEach((id, i) => run('UPDATE pages SET position=?, hidden=? WHERE id=?', i, +!shown.includes(id), id))
  })
  audit(c, 'Edited the menu')
  return c.json({ ok: true })
})

// ---------- Sections and canvases ----------
const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'section'
const RESERVED = ['settings', 'edit', 'setup', 'profile', 'forms', 'menu-editor']
function freeSlug(wid: string, name: string) {
  const base = slugify(name)
  for (let i = 1; ; i++) {
    const s = i === 1 ? base : `${base}-${i}`
    if (!RESERVED.includes(s) && !get('SELECT 1 FROM pages WHERE wid=? AND slug=?', wid, s)) return s
  }
}
function addPage(wid: string, v: any) {
  const name = str(v.name, 'Name', 40)
  const t = templateFor(String(v.template ?? 'custom'), name)
  let collectionId = ''
  if (t.collection) {
    collectionId = newId()
    // A translated starter may be sent by the app; the shape is always checked.
    const defs = v.fields ? fields(v.fields) : t.collection.fields
    run('INSERT INTO collections(id,wid,name,fields,voting) VALUES(?,?,?,?,?)', collectionId, wid, name, JSON.stringify(defs), +t.collection.voting)
  }
  const id = newId()
  const start = v.blocks ? blocks(v.blocks) : t.layouts[0].blocks.map((b) => ({ ...b, id: newId() }))
  const withList = start.map((b) => (LIST_BLOCKS.includes(b.type) && !b.props.collectionId ? { ...b, props: { ...b.props, collectionId } } : b))
  const pos = (get('SELECT MAX(position) p FROM pages WHERE wid=?', wid)?.p ?? -1) + 1
  run('INSERT INTO pages(id,wid,slug,name,icon,template,position,blocks) VALUES(?,?,?,?,?,?,?,?)', id, wid, freeSlug(wid, name), name, icon(v.icon ?? t.icon), t.id, pos, JSON.stringify(withList))
  return { id, collectionId }
}
ws.post('/pages', async (c) => { need(c, 'design'); const v = await c.req.json(); audit(c, 'Added a section', v.name); return c.json(tx(() => addPage(c.get('w').id, v))) })
// Only who sees one section and who edits it, so it can be changed from the section itself without touching the rest.
ws.put('/pages/:id/audience', async (c) => {
  need(c, 'design')
  const v = await c.req.json(), p = get('SELECT name FROM pages WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id) ?? fail('That section no longer exists.', 404)
  run('UPDATE pages SET roles=?, editors=?, hidden=? WHERE id=? AND wid=?', JSON.stringify(ids(v.roles)), JSON.stringify(ids(v.editors)), +!!v.hidden, c.req.param('id'), c.get('w').id)
  audit(c, 'Changed who sees a section', p.name)
  return c.json({ ok: true })
})
/** Sets the whole list of sections at once: used by the wizard and by the menu editor. */
ws.put('/pages', async (c) => {
  need(c, 'design')
  const w = c.get('w')
  const want = list((await c.req.json()).pages, 'Sections', 40)
  if (!want.length) fail('Choose at least one section.')
  tx(() => {
    const keep = new Set(want.map((p) => p.id).filter(Boolean))
    for (const p of all('SELECT id, blocks FROM pages WHERE wid=?', w.id)) if (!keep.has(p.id)) run('DELETE FROM pages WHERE id=?', p.id)
    want.forEach((p, i) => {
      const id = p.id ?? addPage(w.id, p).id
      if (run('UPDATE pages SET name=?, icon=?, hidden=?, roles=?, editors=?, position=? WHERE id=? AND wid=?', str(p.name, 'Name', 40), icon(p.icon), +!!p.hidden, JSON.stringify(ids(p.roles)), JSON.stringify(ids(p.editors)), i, id, w.id).changes !== 1) fail('That section no longer exists.', 404)
    })
    // Same order in the menu, keeping titles, links and pictures where they are.
    const saved = JSON.parse(get('SELECT nav FROM workspaces WHERE id=?', w.id)!.nav)
    if (saved.items) {
      const order = all('SELECT id FROM pages WHERE wid=? AND hidden=0 ORDER BY position', w.id).map((p) => p.id as string)
      const known = order.filter((id) => saved.items.some((i: any) => i.pageId === id))
      saved.items = saved.items.filter((i: any) => i.kind !== 'page' || known.includes(i.pageId))
      const own = new Map(saved.items.filter((i: any) => i.kind === 'page').map((i: any) => [i.pageId, i]))
      let k = 0
      saved.items = saved.items.map((i: any) => (i.kind === 'page' ? own.get(known[k++]) : i))
      run('UPDATE workspaces SET nav=? WHERE id=?', JSON.stringify(saved), w.id)
    }
  })
  audit(c, 'Edited the menu')
  return c.json({ ok: true })
})
ws.put('/pages/:id/blocks', async (c) => {
  const page = get('SELECT editors FROM pages WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id)
  if (!page || !chosen(c, JSON.parse(page.editors))) need(c, 'design')
  const v = await c.req.json(), clean: Block[] = blocks(v.blocks), id = c.req.param('id')
  const now = get('SELECT rev, blocks, look FROM pages WHERE id=? AND wid=?', id, c.get('w').id) ?? fail('That section no longer exists.', 404)
  if (v.rev !== undefined && v.rev !== now.rev && !v.force) fail('Someone saved this section while you were editing.', 409)
  tx(() => {
    if (!get('SELECT 1 FROM page_versions WHERE page_id=?', id)) run('INSERT INTO page_versions(page_id,user_id,blocks,look,at) VALUES(?,?,?,?,?)', id, c.get('w').ownerId, now.blocks, now.look, Date.now() - 1)
    run('UPDATE pages SET blocks=?, look=COALESCE(?,look), rev=rev+1 WHERE id=?', JSON.stringify(clean), v.look ? JSON.stringify(pageLook(v.look)) : null, id)
    run('INSERT INTO page_versions(page_id,user_id,blocks,look,at) SELECT id,?,blocks,look,? FROM pages WHERE id=?', c.get('me').id, Date.now(), id)
    run('DELETE FROM page_versions WHERE page_id=? AND id NOT IN (SELECT id FROM page_versions WHERE page_id=? ORDER BY id DESC LIMIT 40)', id, id)
  })
  audit(c, 'Edited a canvas', get('SELECT name FROM pages WHERE id=?', c.req.param('id'))?.name)
  return c.json({ rev: now.rev + 1 })
})
ws.get('/pages/:id/versions', (c) => {
  const page = get('SELECT editors FROM pages WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id)
  if (!page || !chosen(c, JSON.parse(page.editors))) need(c, 'design')
  return c.json(all('SELECT v.*, u.username, u.display_name, u.avatar FROM page_versions v JOIN users u ON u.id=v.user_id WHERE page_id=? ORDER BY v.id DESC', c.req.param('id')).map((r) => ({ id: r.id, person: person(r), at: r.at, blocks: JSON.parse(r.blocks), look: JSON.parse(r.look) })))
})

// ---------- Roles, integrations, log ----------
/** Nobody can hand out, or take away, something they don't have. Full control is only the owner's to give. */
function mayGive(c: Ctx, perms: Perm[]) {
  const me = c.get('me')
  if (me.isOwner) return
  if (perms.includes('admin')) fail('Only the owner can give or take full control.', 403)
  if (perms.some((p) => !me.perms.has(p))) fail("You can't give or take permissions that you don't have.", 403)
}
const permList = (v: unknown) => {
  const out = [...new Set(list(v ?? [], 'Permissions').filter((p) => PERM_KEYS.includes(p)))] as Perm[]
  return out.length && !out.includes('access') ? (['access', ...out] as Perm[]) : out
}
const differ = (a: Perm[], b: Perm[]) => [...a.filter((x) => !b.includes(x)), ...b.filter((x) => !a.includes(x))]
/** The ceiling for changing ranks. `holder` is the rank of whoever gets it, when it is known. */
function limitsFor(c: Ctx, perms: Perm[], v: any, holder = Infinity): Limits {
  if (!perms.includes('staff.rank')) return {}
  const me = c.get('me'), role = v?.rank ? readRoles(c.get('w').id).find((r) => r.id === String(v.rank)) ?? fail('That rank does not exist.', 404) : null
  if (!me.isOwner && (role ? role.rank : holder - 1) > me.maxRank) fail('Choose up to which rank they can give. It can not be higher than what you can give.', 403)
  return role ? { rank: role.id } : {}
}
const says = (before: Perm[], after: Perm[]) => [...after.filter((x) => !before.includes(x)).map((x) => '+' + x), ...before.filter((x) => !after.includes(x)).map((x) => '-' + x)].join(' ')

ws.put('/roles', async (c) => {
  need(c, 'permissions')
  const w = c.get('w'), me = c.get('me'), v = await c.req.json()
  tx(() => {
    for (const r of readRoles(w.id)) {
      if (!v.perms?.[r.id]) continue
      const next = permList(v.perms[r.id]), changed = differ(r.perms, next), wanted = v.limits?.[r.id]?.rank ?? ''
      if (!changed.length && String(wanted) === (r.limits.rank ?? '')) continue
      if (!me.isOwner && r.rank >= me.rank) fail('You can only change ranks below yours.', 403)
      mayGive(c, changed)
      run('UPDATE roles SET perms=?, limits=? WHERE wid=? AND id=?', JSON.stringify(next), JSON.stringify(limitsFor(c, next, { rank: wanted }, r.rank)), w.id, r.id)
      audit(c, 'Changed permissions', `${r.name} ${says(r.perms, next)}`)
    }
  })
  syncSoon(w.id)
  return c.json({ ok: true })
})

ws.get('/permissions', (c) => {
  need(c, 'permissions')
  const w = c.get('w'), known = new Map(all('SELECT * FROM users').map((u) => [u.id as number, person(u)]))
  return c.json({ teams: readTeams(w.id).map((t) => ({ ...t, people: t.people.map((p) => ({ ...p, person: known.get(p.id) })) })), rules: readRules(w.id).map((r) => ({ ...r, person: known.get(r.userId) })) })
})
async function teamInput(c: Ctx, old?: Team) {
  need(c, 'permissions')
  const v = await c.req.json(), w = c.get('w'), me = c.get('me'), book = readBook(w.id), perms = permList(v.perms)
  mayGive(c, [...new Set([...(old?.perms ?? []), ...perms])])
  const roles = ids(v.roles).filter((r) => book.roles.some((x) => x.id === r))
  const people = list(v.people ?? [], 'People', 500).map((p: any) => ({ id: int(p.id, 'Person', 1, Number.MAX_SAFE_INTEGER), ...(p.until ? { until: date(p.until, 'Date') } : {}), ...(p.head ? { head: true } : {}) }))
  if (new Set(people.map((p) => p.id)).size !== people.length) fail('The same person is twice in the department.')
  for (const p of people) {
    const m = get('SELECT roles FROM members WHERE wid=? AND user_id=?', w.id, p.id)
    if (old?.people.some((o) => o.id === p.id)) continue
    if (!m) fail('That person is not in the group.', 404)
    if (!me.isOwner && p.id !== me.id && resolve(book, p.id, JSON.parse(m!.roles)).rank >= me.rank) fail('You can only add people below you.', 403)
  }
  return { name: str(v.name, 'Name', 40), before: old?.perms ?? [], perms, people, vals: [color(v.color), JSON.stringify(perms), JSON.stringify(limitsFor(c, perms, v.limits)), JSON.stringify(roles), JSON.stringify(people)] as const }
}
const team = (c: Ctx) => readTeams(c.get('w').id).find((t) => t.id === c.req.param('id')) ?? fail('That department does not exist.', 404)
const newHeads = (c: Ctx, name: string, people: Team['people'], old?: Team) => tell(c.get('w').id, people.filter((p) => p.head && !old?.people.some((x) => x.id === p.id && x.head)).map((p) => p.id), 'department-head', { name }, '', c.get('me').id)
ws.post('/teams', async (c) => {
  const t = await teamInput(c), id = newId()
  run('INSERT INTO teams(name,color,perms,limits,roles,people,id,wid) VALUES(?,?,?,?,?,?,?,?)', t.name, ...t.vals, id, c.get('w').id)
  newHeads(c, t.name, t.people); audit(c, 'Created a department', `${t.name} ${says([], t.perms)}`); syncSoon(c.get('w').id)
  return c.json({ id })
})
ws.put('/teams/:id', async (c) => {
  const old = team(c), t = await teamInput(c, old)
  run('UPDATE teams SET name=?,color=?,perms=?,limits=?,roles=?,people=? WHERE id=?', t.name, ...t.vals, old.id)
  newHeads(c, t.name, t.people, old); audit(c, 'Edited a department', `${t.name} ${says(t.before, t.perms)}`); syncSoon(c.get('w').id)
  return c.json({ ok: true })
})
ws.delete('/teams/:id', (c) => { need(c, 'permissions'); const t = team(c); mayGive(c, t.perms); run('DELETE FROM teams WHERE id=?', t.id); audit(c, 'Deleted a department', t.name); return c.json({ ok: true }) })

// The same, from the page of a person.
const mayAssign = (c: Ctx, p: { id: number; rank: number }) => can(c, 'permissions') && p.id !== c.get('me').id && (c.get('me').isOwner || p.rank < c.get('me').rank)
const cantGive = (c: Ctx, t: Team) => { try { mayGive(c, t.perms); limitsFor(c, t.perms, t.limits); return false } catch { return true } }
ws.get('/access/:id/departments', (c) => {
  need(c, 'permissions')
  const { u } = target(c), held = JSON.parse(u.roles) as string[]
  return c.json(readTeams(c.get('w').id).map((t) => { const p = t.people.find((x) => x.id === u.id); return { id: t.id, name: t.name, color: t.color, perms: t.perms, on: !!p, until: p?.until ?? '', byRank: t.roles.some((r) => held.includes(r)), locked: cantGive(c, t) } }))
})
ws.put('/access/:id/departments', async (c) => {
  need(c, 'permissions')
  const { u, access: a } = target(c), w = c.get('w')
  if (!mayAssign(c, { id: u.id, rank: a.rank })) fail('You can only change people below you.', 403)
  const wanted = new Map(list((await c.req.json()).list, 'Departments', 200).map((x: any) => [str(x.id, 'Department', 40), x.until ? date(x.until, 'Date') : '']))
  const before = readTeams(w.id), changes = before.flatMap((t) => { const p = t.people.find((x) => x.id === u.id), until = wanted.get(t.id); return !!p === wanted.has(t.id) && (p?.until ?? '') === (until ?? '') ? [] : [{ t, was: !!p, until }] })
  for (const { t } of changes) { mayGive(c, t.perms); limitsFor(c, t.perms, t.limits) }
  tx(() => { for (const { t, until } of changes) run('UPDATE teams SET people=? WHERE id=?', JSON.stringify([...t.people.filter((x) => x.id !== u.id), ...(until === undefined ? [] : [{ ...t.people.find((x) => x.id === u.id), id: u.id, until: until || undefined }])]), t.id) })
  for (const { t, was, until } of changes) if (was !== (until !== undefined)) tell(w.id, [u.id], until === undefined ? 'department-out' : 'department-in', { name: t.name }, '', c.get('me').id)
  if (changes.length) { audit(c, 'Changed departments', `${u.username}: ${readTeams(w.id).filter((t) => t.people.some((x) => x.id === u.id)).map((t) => t.name).join(', ') || '–'}`); syncSoon(w.id) }
  return c.json({ ok: true })
})

/** Someone's permissions and where each one comes from. */
const target = (c: Ctx) => {
  const id = Number(c.req.param('id')), w = c.get('w'), u = get('SELECT u.*, m.roles FROM users u JOIN members m ON m.user_id=u.id AND m.wid=? WHERE u.id=?', w.id, id) ?? fail('That person is not in the group.', 404)
  return { u, access: resolve(readBook(w.id), id, JSON.parse(u.roles)) }
}
const mayTouch = (c: Ctx, id: number, a: { rank: number; isOwner: boolean }) => !a.isOwner && id !== c.get('me').id && (c.get('me').isOwner || a.rank < c.get('me').rank)
ws.get('/access/:id', (c) => {
  need(c, 'permissions')
  const { u, access: a } = target(c), rule = readRules(c.get('w').id).find((r) => r.userId === u.id)
  return c.json({ person: person(u), role: a.roleName, teams: a.teams.map((t) => ({ name: t.name, color: t.color })), isOwner: a.isOwner, perms: [...a.perms], sources: Object.fromEntries(a.sources), allow: rule?.allow ?? [], deny: rule?.deny ?? [], editable: mayTouch(c, u.id, a) })
})
ws.put('/access/:id', async (c) => {
  need(c, 'permissions')
  const { u, access: a } = target(c), w = c.get('w'), v = await c.req.json(), old = readRules(w.id).find((r) => r.userId === u.id)
  if (!mayTouch(c, u.id, a)) fail('You can only change people below you.', 403)
  const pick = (x: unknown) => [...new Set(list(x ?? [], 'Permissions').filter((p) => PERM_KEYS.includes(p)))] as Perm[]
  const deny = pick(v.deny), allow = pick(v.allow).filter((p) => !deny.includes(p))
  mayGive(c, [...differ(old?.allow ?? [], allow), ...differ(old?.deny ?? [], deny)])
  if (allow.includes('staff.rank')) limitsFor(c, allow, {}, a.rank)
  if (allow.length || deny.length) run('INSERT INTO person_rules VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET allow=excluded.allow, deny=excluded.deny', w.id, u.id, JSON.stringify(allow), JSON.stringify(deny))
  else run('DELETE FROM person_rules WHERE wid=? AND user_id=?', w.id, u.id)
  audit(c, 'Changed the exceptions of a person', `${u.username} ${allow.map((x) => '+' + x).concat(deny.map((x) => '-' + x)).join(' ')}`)
  return c.json({ ok: true })
})
/** Finds a member of the group by username, even if they have never signed in. */
ws.post('/people/find', async (c) => {
  need(c, 'permissions'); limit(c, 'find' + c.get('me').id, 20)
  const w = c.get('w'), name = str((await c.req.json()).username, 'Username', 40).replace(/^@/, '')
  const known = get('SELECT u.* FROM users u JOIN members m ON m.user_id=u.id AND m.wid=? WHERE u.username=? COLLATE NOCASE', w.id, name)
  if (known) return c.json(person(known))
  if (DEMO) fail('There is no Roblox user with that name.', 404)
  const p = await roblox.userByName(name), held = await roblox.userRoles(p.id, w.groupId)
  if (!held.length) fail('That person is not in the group.', 404)
  savePerson({ id: p.id, username: p.username, displayName: p.displayName, avatar: (await roblox.avatars([p.id])).get(p.id) ?? '' })
  run('INSERT INTO members VALUES(?,?,?) ON CONFLICT DO UPDATE SET roles=excluded.roles', w.id, p.id, JSON.stringify(held))
  return c.json(person(get('SELECT * FROM users WHERE id=?', p.id)))
})
ws.post('/sync', async (c) => { need(c, 'permissions'); limit(c, 'sync' + c.get('w').id, 3); if (await sync(c.get('w').id)) fail('Roblox hides the member list of your group. Make it public in the settings of the group, or add an API key with group:read in Settings, Integrations.', 409); return c.json({ people: staff(c.get('w').id).length }) })

trackerRoutes(ws)
miniRoutes(ws)
ws.get('/integrations', (c) => {
  need(c, 'integrations')
  const s = secrets(c.get('w').id), row = get('SELECT ingest_hash, synced_at FROM workspaces WHERE id=?', c.get('w').id)
  return c.json({ robloxKey: !!s.robloxKey, webhook: !!s.webhook, ingest: !!row.ingest_hash, syncedAt: row.synced_at })
})
ws.put('/integrations', async (c) => {
  need(c, 'integrations')
  const v = await c.req.json(), wid = c.get('w').id
  const stored = JSON.parse(get('SELECT secrets FROM workspaces WHERE id=?', wid)!.secrets)
  for (const k of ['robloxKey', 'webhook'] as const) {
    if (v[k] === undefined) continue
    if (v[k] === '') { delete stored[k]; continue }
    const s = str(v[k], 'Value', 4000)
    if (k === 'webhook' && !/^https:\/\/(\w+\.)?discord\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(s)) fail('That is not a Discord webhook address.')
    stored[k] = seal(s)
  }
  run('UPDATE workspaces SET secrets=? WHERE id=?', JSON.stringify(stored), wid)
  audit(c, 'Edited integrations')
  return c.json({ ok: true })
})
ws.post('/ingest-key', (c) => {
  need(c, 'integrations')
  const key = 'bp_' + randomBytes(24).toString('base64url')
  run('UPDATE workspaces SET ingest_hash=? WHERE id=?', sha(key), c.get('w').id)
  audit(c, 'Created a new activity key')
  return c.json({ key })
})
ws.get('/audit', (c) => { need(c, 'audit'); return c.json(all('SELECT a.*, u.username, u.display_name, u.avatar FROM audit a JOIN users u ON u.id=a.user_id WHERE wid=? ORDER BY a.id DESC LIMIT 200', c.get('w').id).map((r) => ({ id: r.id, person: person(r), action: r.action, detail: r.detail, at: r.at }))) })

// ---------- Wall ----------
ws.get('/posts', (c) => {
  need(c, 'wall.view')
  const n = int(c.req.query('limit') ?? 20, 'Limit', 1, 100)
  return c.json(all('SELECT p.*, u.username, u.display_name, u.avatar FROM posts p JOIN users u ON u.id=p.user_id WHERE wid=? ORDER BY pinned DESC, at DESC LIMIT ?', c.get('w').id, n)
    .map((r) => ({ id: r.id, person: person(r), body: r.body, image: r.image, pinned: !!r.pinned, at: r.at, extra: JSON.parse(r.extra),
      reactions: all('SELECT emoji, COUNT(*) n, MAX(user_id=?) mine, GROUP_CONCAT(u.display_name, \', \' ORDER BY x.rowid) who FROM reactions x JOIN users u ON u.id=x.user_id WHERE post_id=? GROUP BY emoji ORDER BY MIN(x.rowid)', c.get('me').id, r.id).map((x) => ({ emoji: x.emoji, n: x.n, mine: !!x.mine, who: x.who })) })))
})
ws.post('/posts', async (c) => {
  need(c, 'wall.post'); limit(c, 'post' + c.get('me').id, 10)
  const v = await c.req.json(), image = safeUrl(v.image)
  const body = str(v.body, 'The post', 5000, image ? 0 : 1)
  run('INSERT INTO posts(id,wid,user_id,body,image,at,extra) VALUES(?,?,?,?,?,?,?)', newId(), c.get('w').id, c.get('me').id, body, image, Date.now(), miniExtra(c.get('w').id, 'post', v.extra))
  notify(c.get('w'), c.get('me').displayName, body)
  const named = new Set([...body.matchAll(/@(\w{3,20})/g)].map((m) => m[1].toLowerCase()))
  if (named.size) tell(c.get('w').id, staff(c.get('w').id).filter((p) => p.can('wall.view') && named.has(p.username.toLowerCase())).map((p) => p.id), 'mention', { who: c.get('me').displayName, text: body.slice(0, 120) }, '', c.get('me').id)
  return c.json({ ok: true })
})
const EMOJI = ['👍', '❤️', '🎉', '😂', '👀', '🫡']
ws.post('/posts/:id/react', async (c) => {
  need(c, 'wall.view')
  const emoji = oneOf((await c.req.json()).emoji, EMOJI, 'Reaction'), id = c.req.param('id')
  if (!get('SELECT 1 FROM posts WHERE id=? AND wid=?', id, c.get('w').id)) fail('That post no longer exists.', 404)
  if (!run('DELETE FROM reactions WHERE post_id=? AND user_id=? AND emoji=?', id, c.get('me').id, emoji).changes) run('INSERT INTO reactions VALUES(?,?,?)', id, c.get('me').id, emoji)
  return c.json({ ok: true })
})
ws.patch('/posts/:id', async (c) => { need(c, 'wall.pin'); run('UPDATE posts SET pinned=? WHERE id=? AND wid=?', +!!(await c.req.json()).pinned, c.req.param('id'), c.get('w').id); return c.json({ ok: true }) })
ws.delete('/posts/:id', (c) => {
  const p = get('SELECT user_id FROM posts WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id)
  if (p && p.user_id !== c.get('me').id) need(c, 'wall.delete')
  if (p) run('DELETE FROM posts WHERE id=?', c.req.param('id'))
  return c.json({ ok: true })
})

// ---------- Activity and quotas ----------
/** Minutes per person inside a range. Visits that cross the edges only count the part inside. */
function minutes(wid: string, from: number, to: number) {
  return new Map(all('SELECT user_id, SUM(MIN(end,?)-MAX(start,?)) ms FROM activity WHERE wid=? AND end>? AND start<? GROUP BY user_id', to, from, wid, from, to).map((r) => [r.user_id as number, Math.floor(r.ms / 60000)]))
}
ws.get('/activity', (c) => {
  const w = c.get('w'), everyone = c.req.query('scope') === 'all'
  if (everyone) need(c, 'activity.all')
  const n = int(c.req.query('days') ?? 14, 'Days', 1, 90)
  const today = localDay(w.timezone)
  const start = Date.UTC(today.y, today.m, today.d) - (n - 1) * DAY
  const days = Array.from({ length: n }, (_, i) => {
    const iso = new Date(start + i * DAY).toISOString().slice(0, 10)
    const [y, m, d] = iso.split('-').map(Number)
    const map = minutes(w.id, localMidnight(w.timezone, y, m - 1, d), localMidnight(w.timezone, y, m - 1, d + 1))
    return { date: iso, minutes: everyone ? [...map.values()].reduce((a, b) => a + b, 0) : map.get(c.get('me').id) ?? 0 }
  })
  return c.json({ days, total: days.reduce((a, d) => a + d.minutes, 0) })
})

ws.get('/leaderboard', (c) => {
  const w = c.get('w')
  need(c, 'activity.all')
  const [from, to] = period(w.timezone, 'week')
  const map = minutes(w.id, from, to)
  return c.json(staff(w.id).map((p) => ({ person: brief(p), minutes: map.get(p.id) ?? 0 })).sort((a, b) => b.minutes - a.minutes).slice(0, int(c.req.query('limit') ?? 10, 'Limit', 1, 200)))
})
ws.post('/activity', async (c) => {
  need(c, 'activity.manage')
  const v = await c.req.json(), w = c.get('w'), team = staff(w.id)
  const people = [...new Set(list(v.userIds, 'People', 200).map(Number))].map((id) => team.find((x) => x.id === id) ?? fail('That person is not in the team.', 404))
  if (!people.length) fail('Choose at least one person.')
  const [y, m, d] = date(v.date, 'Date').split('-').map(Number)
  const n = int(v.minutes, 'Minutes', 1, 1440), start = localMidnight(w.timezone, y, m - 1, d), note = miniText(w.id, 'minutes', 'note', v.note, 'Reason', 200), extra = miniExtra(w.id, 'minutes', v.extra)
  if (start > Date.now()) fail('The date is in the future.')
  tx(() => { for (const p of people) run('INSERT INTO activity(id,wid,user_id,start,end,job,note,author_id,extra) VALUES(?,?,?,?,?,?,?,?,?)', newId(), w.id, p.id, start, start + n * 60000, 'manual', note, c.get('me').id, extra) })
  audit(c, 'Added minutes', `${n}: ${people.map((p) => p.username).join(', ')}`)
  return c.json({ people: people.length })
})
ws.delete('/activity/:id', (c) => { need(c, 'activity.manage'); if (run('DELETE FROM activity WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id).changes) audit(c, 'Removed a visit'); return c.json({ ok: true }) })

const awayNow = (wid: string, iso: string) => new Set(all("SELECT user_id FROM notices WHERE wid=? AND status='approved' AND start<=? AND end>=?", wid, iso, iso).map((r) => r.user_id as number))
const readQuota = (r: any): Quota => ({ id: r.id, name: r.name, metric: r.metric, target: r.target, period: r.period, unit: r.unit, roles: JSON.parse(r.roles) })
/** Every quota with the people of a list who have to meet it, and how far they are. */
function progress(w: Ctx['var']['w'], people: ReturnType<typeof staff>, c?: Ctx, shift = 0) {
  const now = Date.now(), away = awayNow(w.id, localDay(w.timezone).iso)
  return all('SELECT * FROM quotas WHERE wid=? ORDER BY name', w.id).map(readQuota).map((q) => {
    const [from, to] = period(w.timezone, q.period, now, shift)
    const marks = q.metric === 'manual' ? new Map(all('SELECT m.*, u.display_name FROM quota_marks m JOIN users u ON u.id=m.author_id WHERE quota_id=? AND start=?', q.id, from).map((r) => [r.user_id as number, { value: r.value as number, note: r.note as string, by: r.display_name as string, at: r.at as number }])) : null
    const done = marks ? new Map([...marks].map(([id, m]) => [id, m.value])) : q.metric === 'minutes' ? minutes(w.id, from, to)
      : new Map(all(q.metric === 'hosted'
        ? 'SELECT host_id u, COUNT(*) n FROM sessions WHERE wid=? AND start>=? AND start<? AND start<=? GROUP BY host_id'
        : 'SELECT k.user_id u, COUNT(*) n FROM claims k JOIN sessions s ON s.id=k.session_id WHERE wid=? AND start>=? AND start<? AND start<=? GROUP BY k.user_id', w.id, from, to, now).map((r) => [r.u as number, r.n as number]))
    return { ...q, endsAt: to, people: people.filter((p) => fits(p.tokens, q.roles)).map((p) => ({ person: brief(p), value: done.get(p.id) ?? 0, away: away.has(p.id) || !!p.suspended, ...(marks ? { mark: marks.get(p.id) ?? null, canMark: !!c && marksFor(c, p) } : {}) })) }
  })
}
/** Quotas done by hand are marked by the line manager, and by whoever manages quotas with the people below them. */
const marksFor = (c: Ctx, p: ReturnType<typeof staff>[number]) => c.get('me').isOwner || (p.id !== c.get('me').id && (leads(c, p) || (can(c, 'quotas.manage') && p.rank < c.get('me').rank)))
ws.get('/quotas', (c) => {
  const w = c.get('w'), scope = c.req.query('scope'), everyone = scope === 'all' && can(c, 'activity.all'), shift = c.req.query('shift') === '-1' ? -1 : 0, team = staff(w.id)
  // Only what this person has to mark.
  if (scope === 'team') return c.json(progress(w, team.filter((p) => marksFor(c, p)), c, shift).filter((q) => q.metric === 'manual' && q.people.length))
  return c.json(progress(w, team.filter((p) => everyone || p.id === c.get('me').id), c, shift).filter((q) => q.people.length || (everyone && can(c, 'quotas.manage'))))
})
ws.put('/quotas/:id/marks/:uid', async (c) => {
  const w = c.get('w'), r = get("SELECT * FROM quotas WHERE id=? AND wid=? AND metric='manual'", c.req.param('id'), w.id) ?? fail('That quota no longer exists.', 404), q = readQuota(r)
  const p = staff(w.id).find((x) => x.id === Number(c.req.param('uid'))) ?? fail('That person is not in the team.', 404), v = await c.req.json()
  if (!marksFor(c, p)) fail('Only their line manager can mark it.', 403)
  if (!fits(p.tokens, q.roles)) fail('That person does not have this quota.')
  const [start] = period(w.timezone, q.period, Date.now(), v.shift === -1 ? -1 : 0)
  if (v.value === null) run('DELETE FROM quota_marks WHERE quota_id=? AND user_id=? AND start=?', q.id, p.id, start)
  else run('INSERT INTO quota_marks VALUES(?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET value=excluded.value, note=excluded.note, author_id=excluded.author_id, at=excluded.at', q.id, p.id, start, int(v.value, 'Amount', 0, 100000), str(v.note ?? '', 'Note', 300, 0), c.get('me').id, Date.now())
  audit(c, 'Marked a quota', `${p.username}: ${q.name}, ${v.value === null ? '–' : `${v.value}/${q.target}`}`)
  return c.json({ ok: true })
})
async function quotaInput(c: Ctx) {
  need(c, 'quotas.manage')
  const v = await c.req.json()
  return [str(v.name, 'Name', 80), oneOf(v.metric, ['minutes', 'hosted', 'attended', 'manual'], 'Goal'), int(v.target, 'Target', 1, 100000), str(v.unit ?? '', 'Unit', 30, 0), oneOf(v.period, ['week', 'month'], 'Period'), JSON.stringify(ids(v.roles))] as const
}
ws.post('/quotas', async (c) => { const q = await quotaInput(c); run('INSERT INTO quotas(name,metric,target,unit,period,roles,id,wid,at) VALUES(?,?,?,?,?,?,?,?,?)', ...q, newId(), c.get('w').id, Date.now()); audit(c, 'Created a quota', q[0]); return c.json({ ok: true }) })
ws.put('/quotas/:id', async (c) => { const q = await quotaInput(c); run('UPDATE quotas SET name=?,metric=?,target=?,unit=?,period=?,roles=? WHERE id=? AND wid=?', ...q, c.req.param('id'), c.get('w').id); audit(c, 'Edited a quota', q[0]); return c.json({ ok: true }) })
ws.delete('/quotas/:id', (c) => { need(c, 'quotas.manage'); run('DELETE FROM quotas WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id); audit(c, 'Deleted a quota'); return c.json({ ok: true }) })

// ---------- Notices ----------
ws.get('/notices', (c) => {
  const w = c.get('w'), view = oneOf(c.req.query('view') ?? 'mine', ['mine', 'review', 'away'], 'View')
  const every = can(c, 'notices.manage'), mine = view === 'review' && !every ? new Set(staff(w.id).filter((p) => leads(c, p)).map((p) => p.id)) : null
  if (mine && !mine.size) need(c, 'notices.manage')
  const today = localDay(w.timezone).iso
  const base = 'SELECT n.*, u.username, u.display_name, u.avatar FROM notices n JOIN users u ON u.id=n.user_id WHERE wid=? '
  const rows = view === 'mine' ? all(base + 'AND user_id=? ORDER BY at DESC LIMIT 30', w.id, c.get('me').id)
    : view === 'review' ? all(base + "ORDER BY status='pending' DESC, at DESC LIMIT ?", w.id, mine ? 2000 : 60).filter((r) => !mine || mine.has(r.user_id)).slice(0, 60)
    : all(base + "AND status='approved' AND end>=? ORDER BY start LIMIT 60", w.id, today)
  // Reasons can be personal: only the person and whoever reviews can read them.
  return c.json(rows.map((r) => ({ id: r.id, person: person(r), start: r.start, end: r.end, status: r.status, ...(every || mine || r.user_id === c.get('me').id ? { reason: r.reason, note: r.note, extra: JSON.parse(r.extra) } : { reason: '', extra: [] }) })))
})
ws.post('/notices', async (c) => {
  need(c, 'notices.request')
  const v = await c.req.json(), start = date(v.start, 'Start'), end = date(v.end, 'End')
  if (end < start) fail('The end is before the start.')
  if (end < localDay(c.get('w').timezone).iso) fail('Those dates have already passed.')
  run('INSERT INTO notices(id,wid,user_id,start,end,reason,at,extra) VALUES(?,?,?,?,?,?,?,?)', newId(), c.get('w').id, c.get('me').id, start, end, miniText(c.get('w').id, 'notice', 'reason', v.reason, 'Reason', 1000), Date.now(), miniExtra(c.get('w').id, 'notice', v.extra))
  notify(c.get('w'), c.get('me').displayName, `${start} – ${end}`)
  tell(c.get('w').id, [...staff(c.get('w').id).filter((p) => p.can('notices.manage')).map((p) => p.id), ...leadersOf(c.get('w').id, staff(c.get('w').id).find((p) => p.id === c.get('me').id)!)], 'notice', { who: c.get('me').displayName, from: start, to: end }, '', c.get('me').id)
  return c.json({ ok: true })
})
ws.patch('/notices/:id', async (c) => {
  const v = await c.req.json(), status = oneOf(v.status, ['approved', 'denied', 'revoked'], 'Status')
  const n = get('SELECT user_id, start, end, status FROM notices WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id)
  const who = n && staff(c.get('w').id).find((p) => p.id === n.user_id)
  if (!who || !leads(c, who)) need(c, 'notices.manage')
  if (n?.user_id === c.get('me').id && !c.get('me').isOwner) fail('Someone else has to review your own request.', 403)
  if (!n) return fail('That request no longer exists.', 404)
  if (status === 'revoked') {
    const today = localDay(c.get('w').timezone), yesterday = new Date(Date.UTC(today.y, today.m, today.d) - DAY).toISOString().slice(0, 10), note = str(v.note ?? '', 'Reason', 300, 0)
    if (n.status !== 'approved') fail('Only approved time off can be revoked.', 409)
    if (n.end < today.iso) fail('That time off is already over.', 409)
    // The days they have already been away stay as they were: only what is left is taken back.
    if (n.start < today.iso) run('UPDATE notices SET end=?, reviewer_id=?, note=? WHERE id=?', yesterday, c.get('me').id, note, c.req.param('id'))
    else run("UPDATE notices SET status='revoked', reviewer_id=?, note=? WHERE id=?", c.get('me').id, note, c.req.param('id'))
    tell(c.get('w').id, [n.user_id], 'notice-revoked', { from: n.start, to: n.end, note }, '', c.get('me').id)
    audit(c, 'Revoked time off', `${who?.username ?? n.user_id}: ${n.start} – ${n.end}`)
    return c.json({ ok: true })
  }
  if (n.status === 'revoked') fail('That time off was revoked. They have to ask again.', 409)
  run('UPDATE notices SET status=?, reviewer_id=? WHERE id=? AND wid=?', status, c.get('me').id, c.req.param('id'), c.get('w').id)
  tell(c.get('w').id, [n.user_id], status === 'approved' ? 'notice-yes' : 'notice-no', { from: n.start, to: n.end }, '', c.get('me').id)
  audit(c, status === 'approved' ? 'Approved time off' : 'Denied time off')
  return c.json({ ok: true })
})
ws.delete('/notices/:id', (c) => { run('DELETE FROM notices WHERE id=? AND wid=? AND user_id=?', c.req.param('id'), c.get('w').id, c.get('me').id); return c.json({ ok: true }) })

// ---------- Sessions ----------
ws.get('/sessions', (c) => {
  need(c, 'sessions.view')
  const from = Number(c.req.query('from')) || Date.now() - 2 * 3600_000, to = Number(c.req.query('to')) || from + 30 * DAY
  const rows = all('SELECT s.*, u.username, u.display_name, u.avatar FROM sessions s JOIN users u ON u.id=s.host_id WHERE wid=? AND start>=? AND start<? ORDER BY start LIMIT 200', c.get('w').id, from, to)
  return c.json(rows.map((r) => ({
    id: r.id, typeId: r.type_id, title: r.title, start: r.start, minutes: r.minutes, extra: JSON.parse(r.extra), host: person({ ...r, id: r.host_id }),
    claims: all('SELECT k.slot, k.user_id, u.username, u.display_name, u.avatar FROM claims k JOIN users u ON u.id=k.user_id WHERE session_id=?', r.id).map((k) => ({ slot: k.slot, person: person(k) })),
  })))
})
async function sessionInput(c: Ctx) {
  const v = await c.req.json()
  if (!get('SELECT 1 FROM session_types WHERE id=? AND wid=?', String(v.typeId), c.get('w').id)) fail('Choose a type of session.')
  return [String(v.typeId), miniText(c.get('w').id, 'session', 'title', v.title, 'Title', 100), int(v.start, 'Date', Date.now() - 365 * DAY, Date.now() + 730 * DAY), int(v.minutes, 'Length', 5, 1440), miniExtra(c.get('w').id, 'session', v.extra)] as const
}
ws.post('/sessions', async (c) => {
  if (!can(c, 'sessions.manage')) need(c, 'sessions.host')
  const s = await sessionInput(c)
  run('INSERT INTO sessions(type_id,title,start,minutes,extra,id,wid,host_id) VALUES(?,?,?,?,?,?,?,?)', ...s, newId(), c.get('w').id, c.get('me').id)
  notify(c.get('w'), s[1] || get('SELECT name FROM session_types WHERE id=?', s[0])!.name, `<t:${Math.floor(s[2] / 1000)}:F>`)
  return c.json({ ok: true })
})
const ownSession = (c: Ctx) => {
  const s = get('SELECT * FROM sessions WHERE id=? AND wid=?', c.req.param('id')!, c.get('w').id) ?? fail('That session no longer exists.', 404)
  if (s.host_id === c.get('me').id) { if (!can(c, 'sessions.manage')) need(c, 'sessions.host') } else need(c, 'sessions.manage')
  return s
}
ws.put('/sessions/:id', async (c) => { ownSession(c); const s = await sessionInput(c); run('UPDATE sessions SET type_id=?,title=?,start=?,minutes=?,extra=? WHERE id=?', ...s, c.req.param('id')); return c.json({ ok: true }) })
ws.delete('/sessions/:id', (c) => { ownSession(c); run('DELETE FROM sessions WHERE id=?', c.req.param('id')); return c.json({ ok: true }) })
ws.post('/sessions/:id/claim', async (c) => {
  need(c, 'sessions.claim')
  const slot = (await c.req.json()).slot as string | null, me = c.get('me').id, id = c.req.param('id')
  const s = get('SELECT s.start, s.minutes, s.host_id, t.slots FROM sessions s JOIN session_types t ON t.id=s.type_id WHERE s.id=? AND s.wid=?', id, c.get('w').id) ?? fail('That session no longer exists.', 404)
  if (s.start + s.minutes * 60000 < Date.now()) fail('This session is over.')
  tx(() => {
    run('DELETE FROM claims WHERE session_id=? AND user_id=?', id, me)
    if (slot === null) return
    const def = (JSON.parse(s.slots) as { name: string; count: number }[]).find((x) => x.name === slot) ?? fail('That spot does not exist.')
    if (get('SELECT COUNT(*) n FROM claims WHERE session_id=? AND slot=?', id, slot)!.n >= def.count) fail('That spot has just been taken.', 409)
    run('INSERT INTO claims VALUES(?,?,?)', id, slot, me)
  })
  if (slot !== null) tell(c.get('w').id, [s.host_id], 'claim', { who: c.get('me').displayName, slot, at: String(s.start) }, '', me)
  return c.json({ ok: true })
})
ws.put('/session-types', async (c) => {
  need(c, 'sessions.types')
  const want = list((await c.req.json()).types, 'Types', 30), wid = c.get('w').id
  tx(() => {
    const keep = new Set(want.map((t) => t.id))
    for (const t of all('SELECT id FROM session_types WHERE wid=?', wid)) if (!keep.has(t.id)) run('DELETE FROM session_types WHERE id=?', t.id)
    for (const t of want) {
      const slots = list(t.slots, 'Spots', 12).map((s) => ({ name: str(s.name, 'Spot', 40), count: int(s.count, 'Spots', 1, 200) }))
      if (new Set(slots.map((s) => s.name)).size !== slots.length) fail('Two spots share the same name.')
      const vals = [str(t.name, 'Name', 60), color(t.color), JSON.stringify(slots)] as const
      if (t.id && get('SELECT 1 FROM session_types WHERE id=? AND wid=?', t.id, wid)) run('UPDATE session_types SET name=?,color=?,slots=? WHERE id=?', ...vals, t.id)
      else run('INSERT INTO session_types(name,color,slots,id,wid) VALUES(?,?,?,?,?)', ...vals, newId(), wid)
    }
  })
  audit(c, 'Edited session types')
  return c.json({ ok: true })
})

// ---------- Staff ----------
ws.get('/staff', (c) => {
  need(c, 'staff.view')
  const w = c.get('w'), [from, to] = period(w.timezone, 'week')
  const map = can(c, 'activity.all') ? minutes(w.id, from, to) : null, away = awayNow(w.id, localDay(w.timezone).iso)
  return c.json(staff(w.id).map(({ tokens, can: _, suspended, ...p }) => ({ ...p, away: away.has(p.id), minutes: map ? map.get(p.id) ?? 0 : null })))
})
/** Names only, for pickers and lists. */
ws.get('/people', (c) => c.json(staff(c.get('w').id).map((p) => ({ id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar }))))
const canRank = (c: Ctx, id: number, rank: number) => can(c, 'staff.rank') && id !== c.get('me').id && rank <= c.get('me').maxRank
ws.post('/staff/:id/log', async (c) => {
  need(c, 'staff.write')
  const v = await c.req.json(), w = c.get('w')
  const p = staff(w.id).find((x) => x.id === Number(c.req.param('id'))) ?? fail('That person is not in the team.', 404)
  run('INSERT INTO staff_log(id,wid,user_id,author_id,kind,body,at,extra) VALUES(?,?,?,?,?,?,?,?)', newId(), w.id, p.id, c.get('me').id, oneOf(v.kind, ['note', 'warning', 'praise'], 'Type'), miniText(w.id, 'history', 'body', v.body, 'Text', 2000), Date.now(), miniExtra(w.id, 'history', v.extra))
  return c.json({ ok: true })
})
ws.delete('/log/:id', (c) => { need(c, 'staff.delete'); if (run("DELETE FROM staff_log WHERE id=? AND wid=? AND kind<>'rank'", c.req.param('id'), c.get('w').id).changes) audit(c, 'Deleted a staff note'); return c.json({ ok: true }) })
async function setRank(c: Ctx, p: ReturnType<typeof staff>[number], to: ReturnType<typeof readRoles>[number]) {
  const w = c.get('w'), me = c.get('me')
  if (!DEMO) {
    const key = secrets(w.id).robloxKey ?? process.env.ROBLOX_API_KEY
    if (!key) fail('Add a Roblox API key in Settings, Integrations to change ranks from here.')
    await roblox.changeRole(w.groupId, p.id, p.roleId, to.id, key!)
  }
  const held = JSON.stringify([...p.roleIds.filter((r) => (r !== p.roleId || r === roblox.BASE_ROLE) && r !== to.id), to.id])
  // They may come from outside the team, or leave it with this change.
  run('INSERT INTO members VALUES(?,?,?) ON CONFLICT DO UPDATE SET roles=excluded.roles', w.id, p.id, held)
  keepOutsider(w.id, p.id, JSON.parse(held))
  trackRanks(w.id, [{ id: p.id, roleId: to.id, role: to.name }])
  run('INSERT INTO staff_log(id,wid,user_id,author_id,kind,body,at) VALUES(?,?,?,?,?,?,?)', newId(), w.id, p.id, me.id, 'rank', `${p.role} → ${to.name}`, Date.now())
  tell(w.id, [p.id], 'rank', { rank: to.name }, '', me.id)
}
ws.post('/staff/:id/rank', async (c) => {
  const w = c.get('w'), me = c.get('me')
  const p = staff(w.id).find((x) => x.id === Number(c.req.param('id'))) ?? fail('That person is not in the team.', 404)
  if (!canRank(c, p.id, p.rank)) fail('You can only change the rank of people below you.', 403)
  const wanted = String((await c.req.json()).roleId)
  const to = readRoles(w.id).find((r) => r.id === wanted) ?? fail('That rank does not exist.', 404)
  if (to.rank > me.maxRank) fail('You can not give a rank that high.', 403)
  if (to.id === p.roleId) fail('They already have that rank.')
  await setRank(c, p, to)
  audit(c, 'Changed a rank', `${p.username}: ${p.role} → ${to.name}`)
  return c.json({ ok: true })
})
disciplineRoutes(ws, { canRank, setRank })
demoPeople(ws)
taskRoutes(ws)
courseRoutes(ws)
departmentRoutes(ws, { cantGive, mayAssign })
promotionRoutes(ws, { progress, canPropose, canRank })
outsideRoutes(ws, { canPropose, limit })

docRoutes(ws)

// ---------- Custom lists ----------
const collection = (c: Ctx, id: string) => {
  const r = get('SELECT * FROM collections WHERE id=? AND wid=?', id, c.get('w').id)
  const x = r && readCollection(r)
  return x && (can(c, 'lists') || allowed(c, x.viewRoles)) ? x : fail('That list does not exist.', 404)
}
ws.post('/collections', async (c) => { need(c, 'lists'); const v = await c.req.json(), id = newId(); run('INSERT INTO collections(id,wid,name,fields,voting) VALUES(?,?,?,?,?)', id, c.get('w').id, str(v.name, 'Name', 60), JSON.stringify(fields(v.fields)), +!!v.voting); audit(c, 'Created a list', v.name); return c.json({ id }) })
ws.put('/collections/:id', async (c) => {
  need(c, 'lists')
  const v = await c.req.json()
  run('UPDATE collections SET name=?,fields=?,voting=?,view_roles=?,add_roles=?,manage_roles=? WHERE id=? AND wid=?', str(v.name, 'Name', 60), JSON.stringify(fields(v.fields)), +!!v.voting, JSON.stringify(ids(v.viewRoles)), JSON.stringify(ids(v.addRoles)), JSON.stringify(ids(v.manageRoles)), c.req.param('id'), c.get('w').id)
  audit(c, 'Edited a list', v.name)
  return c.json({ ok: true })
})
ws.delete('/collections/:id', (c) => { need(c, 'lists'); run('DELETE FROM collections WHERE id=? AND wid=?', c.req.param('id'), c.get('w').id); audit(c, 'Deleted a list'); return c.json({ ok: true }) })
ws.get('/collections/:id/records', (c) => {
  const x = collection(c, c.req.param('id')), w = c.get('w'), team = new Set(staff(w.id).map((p) => p.id)), known = new Map<number, ReturnType<typeof card> | null>()
  const who = (id: number) => { if (!known.has(id)) { const p = anyone(w.id, id); known.set(id, p ? card(c, p, team.has(id), !!p.roleId && canPropose(c, p)) : null) } return known.get(id)! }
  const deals = can(c, 'staff.rank') || can(c, 'staff.propose'), people = (x.fields as CollectionField[]).filter((f) => f.type === 'member')
  const asked = (id: number, since: number) => (deals && id !== c.get('me').id && get('SELECT to_name, status FROM proposals WHERE wid=? AND user_id=? AND at>=? ORDER BY at DESC LIMIT 1', w.id, id, since)) || null
  return c.json(all('SELECT r.*, u.username, u.display_name, u.avatar, (SELECT COUNT(*) FROM votes WHERE record_id=r.id) n, EXISTS(SELECT 1 FROM votes WHERE record_id=r.id AND user_id=?) mine FROM records r JOIN users u ON u.id=r.user_id WHERE collection_id=? ORDER BY n DESC, at DESC LIMIT 500', c.get('me').id, x.id)
    .map((r) => { const data = JSON.parse(r.data), first = people.find((f) => data[f.id]); const p = first && asked(data[first.id], r.at)
      return { id: r.id, data, who: Object.fromEntries(people.filter((f) => data[f.id]).map((f) => [f.id, who(data[f.id])])), proposal: p ? { to: p.to_name, status: p.status } : null, person: person(r), at: r.at, votes: r.n, voted: !!r.mine } }))
})
/** Someone new in an entry has to be on the team or looked up first. Whoever was already there can stay. */
const entry = (c: Ctx, defs: Parameters<typeof record>[0], data: unknown, before: Record<string, unknown> = {}) => {
  const out = record(defs, data)
  for (const f of defs) if (f.type === 'member' && out[f.id] && out[f.id] !== before[f.id] && !anyone(c.get('w').id, out[f.id] as number)) fail('Look up that person first.')
  return JSON.stringify(out)
}
ws.post('/collections/:id/records', async (c) => {
  const x = collection(c, c.req.param('id'))
  if (!allowed(c, x.addRoles)) need(c, 'records.manage')
  run('INSERT INTO records VALUES(?,?,?,?,?)', newId(), x.id, entry(c, x.fields, (await c.req.json()).data), c.get('me').id, Date.now())
  return c.json({ ok: true })
})
const ownRecord = (c: Ctx) => {
  const x = collection(c, c.req.param('id')!), r = get('SELECT * FROM records WHERE id=? AND collection_id=?', c.req.param('rid')!, x.id) ?? fail('That entry no longer exists.', 404)
  if (r.user_id !== c.get('me').id && !chosen(c, x.manageRoles)) need(c, 'records.manage')
  return x
}
ws.put('/collections/:id/records/:rid', async (c) => { const x = ownRecord(c), rid = c.req.param('rid'), was = JSON.parse(get('SELECT data FROM records WHERE id=?', rid)!.data); run('UPDATE records SET data=? WHERE id=?', entry(c, x.fields, (await c.req.json()).data, was), rid); return c.json({ ok: true }) })
ws.delete('/collections/:id/records/:rid', (c) => { ownRecord(c); run('DELETE FROM records WHERE id=?', c.req.param('rid')); return c.json({ ok: true }) })
ws.post('/collections/:id/records/:rid/vote', (c) => {
  const x = collection(c, c.req.param('id')), rid = c.req.param('rid')
  if (!x.voting || !get('SELECT 1 FROM records WHERE id=? AND collection_id=?', rid, x.id)) fail('You can not vote here.')
  if (!run('DELETE FROM votes WHERE record_id=? AND user_id=?', rid, c.get('me').id).changes) run('INSERT INTO votes VALUES(?,?)', rid, c.get('me').id)
  return c.json({ ok: true })
})

// ---------- Numbers ----------
ws.get('/stat/:metric', (c) => {
  const w = c.get('w'), [from, to] = period(w.timezone, 'week')
  const sum = (a: number, b: number) => [...minutes(w.id, a, b).values()].reduce((x, y) => x + y, 0)
  const count = (a: number, b: number) => get('SELECT COUNT(*) n FROM sessions WHERE wid=? AND start>=? AND start<?', w.id, a, b)!.n as number
  const [pf, pt] = period(w.timezone, 'week', Date.now(), -1)
  switch (c.req.param('metric')) {
    case 'members': return c.json({ value: staff(w.id).length })
    case 'group': return c.json({ value: readRoles(w.id).reduce((a, r) => a + r.memberCount, 0) })
    case 'minutes': need(c, 'activity.all'); return c.json({ value: sum(from, to), before: sum(pf, pt) })
    case 'sessions': return c.json({ value: count(from, to), before: count(pf, pt) })
    case 'away': return c.json({ value: awayNow(w.id, localDay(w.timezone).iso).size })
    case 'pending': need(c, 'notices.manage'); return c.json({ value: get("SELECT COUNT(*) n FROM notices WHERE wid=? AND status='pending'", w.id)!.n })
    default: return fail('That number does not exist.', 404)
  }
})

// ---------- Notifications, search and who is here ----------
ws.get('/notifications', (c) => c.json(all('SELECT * FROM notifications WHERE wid=? AND user_id=? ORDER BY id DESC LIMIT 50', c.get('w').id, c.get('me').id).map((r) => ({ id: r.id, kind: r.kind, data: JSON.parse(r.data), link: r.link, at: r.at, seen: !!r.seen }))))
ws.post('/notifications/seen', (c) => { run('UPDATE notifications SET seen=1 WHERE wid=? AND user_id=? AND seen=0', c.get('w').id, c.get('me').id); return c.json({ ok: true }) })
ws.get('/online', (c) => {
  need(c, 'staff.view')
  const here = online(c.get('w').id)
  return c.json(staff(c.get('w').id).filter((p) => here.has(p.id)).map(({ id, username, displayName, avatar, role }) => ({ id, username, displayName, avatar, role })))
})
ws.get('/search', (c) => {
  const q = (c.req.query('q') ?? '').trim().toLowerCase().replace(/^@/, '').slice(0, 60), w = c.get('w'), like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  if (q.length < 2) return c.json({ people: [], docs: [], posts: [], sessions: [] })
  return c.json({
    people: can(c, 'staff.view') ? staff(w.id).filter((p) => (p.username + ' ' + p.displayName).toLowerCase().includes(q)).slice(0, 6).map(({ id, username, displayName, avatar, role }) => ({ id, username, displayName, avatar, role })) : [],
    docs: searchDocs(c, like),
    posts: can(c, 'wall.view') ? all("SELECT p.id, p.body, p.at, u.display_name FROM posts p JOIN users u ON u.id=p.user_id WHERE wid=? AND body LIKE ? ESCAPE '\\' ORDER BY at DESC LIMIT 4", w.id, like).map((p) => ({ id: p.id, text: p.body.slice(0, 140), who: p.display_name, at: p.at })) : [],
  })
})

peopleRoutes(ws, { minutes, canRank, quotas: (w, people, c) => progress(w, people, c).filter((q) => q.people.length), more: (c, p) => { const see = can(c, 'staff.sanction') || can(c, 'staff.notes'), mine = p.id === c.get('me').id; return { leads: leads(c, p), canAssign: mayAssign(c, p), canSanction: canSanction(c, p), canPropose: canPropose(c, p), sanctions: see || (mine && c.get('w').discipline.show), suspended: see ? p.suspended : 0 } } })
reportRoutes(ws, { minutes, progress })
automationRoutes(ws, { progress, send: async (path, init) => api.request(path, init) })
widgetRoutes(ws, { minutes, quotas: progress })
liveRoutes(ws)
designRoutes(ws, freeSlug)
staffForms(ws)
api.route('/w/:wid', ws)
export { addPage }
