import { runAutomations } from './automations.ts'
import { sendReports } from './report.ts'
import { checkAttendance, makeSessions } from './sessions.ts'
import { remindTasks } from './tasks.ts'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { compress } from 'hono/compress'
import { HTTPException } from 'hono/http-exception'
import { existsSync, readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { api } from './api.ts'
import { needsOwner, PUBLIC_URL, SETUP_CODE } from './auth.ts'
import { all, db, DEMO, UPLOAD_DIR } from './db.ts'
import { freshen } from './company.ts'
import { closeAll } from './live.ts'
import { RobloxError } from './roblox.ts'
import { startStorage, stopStorage } from './storage.ts'
import { syncSoon } from './workspace.ts'

export const app = new Hono()

app.use('*', async (c, next) => {
  await next()
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'same-origin')
  c.header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
})
const small = compress()
app.use('*', (c, next) => (c.req.path.endsWith('/events') || c.req.path.startsWith('/uploads/') ? next() : small(c, next)))
const normal = bodyLimit({ maxSize: 11_000_000 }), large = bodyLimit({ maxSize: 45_000_000 })
app.use('/api/*', (c, next) => (c.req.path.endsWith('/design') ? large : normal)(c, next))
app.get('/healthz', (c) => c.text('ok'))
app.use('/api/*', async (c, next) => {
  // Browsers always send Origin on writes: anything coming from another site is refused.
  if (!['GET', 'HEAD'].includes(c.req.method) && !c.req.path.startsWith('/api/ingest/')) {
    const origin = c.req.header('origin')
    const ok = !!origin && (origin === PUBLIC_URL || (URL.canParse(origin) && new URL(origin).host === c.req.header('host')))
    if (!ok) throw new HTTPException(403, { message: `This address is not allowed. Set PUBLIC_URL to the address you use in the browser.` })
  }
  await next()
  c.header('Cache-Control', 'no-store')
})
app.route('/api', api)
app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404))
app.use('/uploads/*', serveStatic({ root: relative(process.cwd(), UPLOAD_DIR) || '.', rewriteRequestPath: (p) => p.replace(/^\/uploads/, '') }))
app.all('/uploads/*', (c) => c.text('Not found', 404))
// File names carry a hash of their content, so browsers can keep them for good.
app.use('/assets/*', async (c, next) => { await next(); if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable') })
app.use('*', serveStatic({ root: 'dist' }))
app.get('*', (c) => (existsSync('dist/index.html') ? c.html(readFileSync('dist/index.html', 'utf8')) : c.text('Run "npm run build" first.', 503)))

app.onError((e, c) => {
  if (e instanceof HTTPException) return c.json({ error: e.message }, e.status)
  if (e instanceof RobloxError) return c.json({ error: e.message }, e.status as 502)
  if (e instanceof SyntaxError) return c.json({ error: 'The request is not valid.' }, 400)
  console.error(e)
  return c.json({ error: 'Something failed on the server. The details are in its log.' }, 500)
})

if (process.env.NODE_ENV !== 'test') {
  if (DEMO) { (await import('./demo.ts')).seed(); freshen(); makeSessions(); setInterval(freshen, 30 * 60_000) }
  const port = Number(process.env.PORT ?? 3000)
  const server = serve({ fetch: app.fetch, port }, () => {
    console.log(`\n  Baseplate is ready at ${PUBLIC_URL}`)
    if (DEMO) console.log('  Demo mode: everyone enters as the owner. Delete demo.db to start again.\n')
    else console.log(needsOwner() ? `  First time here? Your setup code is: ${SETUP_CODE}\n` : `  Can't get in? The owner can use this code: ${SETUP_CODE}\n`)
  })
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => { closeAll(); server.close(); void Promise.all([stopStorage(), new Promise((r) => setTimeout(r, 300))]).then(() => { db.close(); process.exit(0) }) })
  startStorage()
  const often = () => { remindTasks(); sendReports(); makeSessions() }
  setTimeout(often, 8000); setInterval(often, 30 * 60_000)
  const rules = () => runAutomations().catch(console.error)
  setTimeout(checkAttendance, 10_000); setInterval(checkAttendance, 5 * 60_000)
  setTimeout(rules, 12_000); setInterval(rules, 5 * 60_000)
  if (!DEMO) {
    const everyone = () => all("SELECT id FROM workspaces").forEach((w) => syncSoon(w.id))
    setTimeout(everyone, 5000)
    setInterval(everyone, 30 * 60_000)
  }
}
