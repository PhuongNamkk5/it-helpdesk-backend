import { cpSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

const frontend = resolve(process.env.FRONTEND_DIR || '../it-helpdesk-frontend')
const npm = process.env.npm_execpath
if (!npm || !existsSync(resolve(frontend, 'package.json')))
  throw new Error(
    'Run npm run build:demo with FRONTEND_DIR pointing to the frontend repo',
  )
for (const cwd of [frontend, process.cwd()]) {
  execFileSync(process.execPath, [npm, 'run', 'build'], {
    cwd,
    stdio: 'inherit',
  })
}
const source = resolve(frontend, 'dist')
if (!existsSync(resolve(source, 'index.html')))
  throw new Error('Missing frontend build')
cpSync(source, resolve('dist/public'), { recursive: true })
