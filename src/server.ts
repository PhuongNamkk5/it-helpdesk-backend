import { app } from './app.js'

const port = Number(process.env.PORT ?? 3000)
const host = process.env.HOST ?? '127.0.0.1'
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error('Invalid PORT')
if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.DATABASE_URL || (process.env.JWT_SECRET?.length ?? 0) < 32)
)
  throw new Error('Missing DATABASE_URL or invalid JWT_SECRET')

app.listen(port, host, (error?: Error) => {
  if (error) throw error
  console.log('IT Helpdesk listening on ' + host + ':' + port)
})
