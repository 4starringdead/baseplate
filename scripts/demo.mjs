// Opens the demo, also on Windows. `npm run demo:new` is for creating the company it shows: see docs/developing.md.
import { createServer } from 'node:net'

const fresh = process.argv[2] === 'new', free = (port) => new Promise((done) => { const s = createServer().once('error', () => done(false)).listen(port, '0.0.0.0', () => s.close(() => done(true))) })
process.env.DEMO = fresh ? 'new' : '1'
if (fresh) process.env.DATA_DIR ??= 'data-new'
let port = Number(process.env.PORT) || 3000
// Another copy may be open. Without this, it is easy to end up looking at the old one.
while (!(await free(port))) port++
process.env.PORT = String(port)
await import('../server/index.ts')
