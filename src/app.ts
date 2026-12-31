import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { accounts } from './accounts.js'
import express from 'express'

export const app = express()
app.disable('x-powered-by')
app.use(express.json())
app.get('/api/v1/health', (_req, res) => {
  res
    .set('Cache-Control', 'no-store')
    .json({ service: 'it-helpdesk', status: 'ok' })
})
app.use('/api/v1', accounts)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'NOT_FOUND' })
})

if (process.env.SERVE_UI === '1') {
  const root = fileURLToPath(new URL('./public/', import.meta.url))
  if (!existsSync(join(root, 'index.html')))
    throw new Error('Run npm run build:demo first')
  app.use(express.static(root, { dotfiles: 'deny' }))
}
