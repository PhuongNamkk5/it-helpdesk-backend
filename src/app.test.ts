import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { app } from './app.js'

test('API health and missing route', async t => {
  const server = app.listen(0, '127.0.0.1')
  t.after(() => { server.close() })
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const base = 'http://127.0.0.1:' + address.port + '/api/v1'
  const health = await fetch(base + '/health')
  assert.equal(health.status, 200)
  assert.deepEqual(await health.json(), { service: 'it-helpdesk', status: 'ok' })
  const missing = await fetch(base + '/missing')
  assert.equal(missing.status, 404)
  assert.deepEqual(await missing.json(), { error: 'NOT_FOUND' })
})
