import { test } from 'node:test'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import { app } from './app.js'
import { db } from './db.js'

test('FR-01 / FR-02: profile, authorization and immediate revocation across devices', async (t) => {
  const server = app.listen(0, '127.0.0.1')
  const tag = randomUUID()
  const adminEmail = 'admin-' + tag + '@example.test'
  const email = tag + '@example.test'
  const password = randomUUID()
  const department = 'Test ' + tag
  t.after(async () => {
    server.close()
    await db.user.deleteMany({ where: { email: { in: [email, adminEmail] } } })
    await db.department.deleteMany({ where: { name: department } })
    await db.$disconnect()
  })
  await once(server, 'listening')
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  const base = 'http://127.0.0.1:' + addr.port + '/api/v1'
  async function request(
    path: string,
    status: number,
    cookie = '',
    method = 'GET',
    data?: object,
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        cookie,
        'Content-Type': 'application/json',
        'X-Helpdesk': '1',
      },
      body: JSON.stringify(data),
    })
    assert.equal(response.status, status, method + ' ' + path)
    return response
  }
  async function login(email: string, password: string) {
    const r = await request('/auth/login', 204, '', 'POST', { email, password })
    return r.headers
      .getSetCookie()
      .map((s) => s.split(';')[0])
      .join('; ')
  }
  const { id: departmentId } = await db.department.create({
    data: { name: department },
  })
  await db.user.create({
    data: {
      email: adminEmail,
      fullName: 'Test Admin',
      role: 'ADMIN',
      departmentId,
      passwordHash: await bcrypt.hash(password, 10),
    },
  })
  const admin = await login(adminEmail, password)
  const input = {
    fullName: 'Lan Nguyễn',
    email,
    password,
    departmentId,
    role: 'EMPLOYEE',
    isActive: true,
  }
  const user = await (await request('/users', 201, admin, 'POST', input)).json()
  assert.equal(user.passwordHash, undefined)
  await request('/users', 409, admin, 'POST', {
    ...input,
    email: email.toUpperCase(),
  })
  const first = await login(email, password)
  const second = await login(email, password)
  await request('/users', 403, first)
  await request('/me', 422, first, 'PATCH', { role: 'ADMIN' })
  await request('/me', 200, first, 'PATCH', { fullName: 'Lan Trần' })
  assert.equal(
    (await (await request('/me', 200, second)).json()).fullName,
    'Lan Trần',
  )
  const path = '/users/' + user.id
  await request(path, 200, admin, 'PATCH', { isActive: false })
  for (const session of [first, second]) {
    await request('/me', 401, session)
    await request('/auth/refresh', 401, session, 'POST', {})
  }
  await request('/auth/login', 401, '', 'POST', { email, password })
  await request(path, 200, admin, 'PATCH', { isActive: true })
  await request('/me', 401, first)
  await request('/auth/refresh', 401, second, 'POST', {})
  const third = await login(email, password)
  await request(path, 200, admin, 'PATCH', { role: 'IT_SUPPORT' })
  await request('/me', 401, third)
  const fourth = await login(email, password)
  assert.equal(
    (await (await request('/me', 200, fourth)).json()).role,
    'IT_SUPPORT',
  )
  await request('/auth/refresh', 204, fourth, 'POST', {})
  const newPassword = randomUUID()
  await request('/me/change-password', 204, fourth, 'POST', {
    currentPassword: password,
    newPassword,
  })
  await request('/me', 401, fourth)
  await request('/auth/login', 401, '', 'POST', { email, password })
  const final = await login(email, newPassword)
  await request('/auth/logout', 204, final, 'POST', {})
  await request('/me', 401, final)
  await request('/auth/refresh', 401, final, 'POST', {})
})
