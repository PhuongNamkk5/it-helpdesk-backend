import { app } from './app.js'

app.listen(3000, '127.0.0.1', (error?: Error) => {
  if (error) throw error
  console.log('IT Helpdesk API: http://127.0.0.1:3000/api/v1/health')
})
