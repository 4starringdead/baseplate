// Runs the API (with reload) and Vite side by side. Open http://localhost:5173
import { spawn } from 'node:child_process'
const env = { ...process.env, PUBLIC_URL: process.env.PUBLIC_URL ?? 'http://localhost:5173' }
const kids = [
  spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--watch', 'server/index.ts'], { stdio: 'inherit', env }),
  spawn('npx', ['vite'], { stdio: 'inherit', env, shell: process.platform === 'win32' }),
]
const stop = () => { kids.forEach((k) => k.kill()); process.exit() }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
kids.forEach((k) => k.on('exit', stop))
