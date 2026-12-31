import 'dotenv/config'
import { createServer } from 'node:https'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { chromium, type Page } from 'playwright-core'
import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import { db } from '../src/db.js'

const url = new URL(process.env.DATABASE_URL!)
assert.ok(
  ['127.0.0.1', 'localhost'].includes(url.hostname),
  'Local database required',
)
process.env.NODE_ENV = 'production'
process.env.SERVE_UI = '1'
process.env.JWT_SECRET = randomUUID()
const { app } = await import('../dist/app.js')
const ssl = process.env.OPENSSL_BIN || 'openssl'
const pem = execFileSync(
  ssl,
  [
    'req',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-x509',
    '-keyout',
    '-',
    '-subj',
    '/CN=localhost',
    '-days',
    '1',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
).toString()
const key = pem.match(
  /-----BEGIN PRIVATE KEY-----[\s\S]*?-----END PRIVATE KEY-----/,
)?.[0]
const cert = pem.match(
  /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/,
)?.[0]
if (!key || !cert) throw Error('Unable to generate local certificate')
const server = createServer({ key, cert }, app)
const browser = await chromium.launch({ channel: 'chrome' })
const tag = randomUUID().slice(0, 8)
const name = 'Mạng văn phòng ' + tag
const password = randomUUID()
const emails = ['employee', 'admin', 'tech'].map(
  (n) => n + tag + '@example.test',
)
const btn = (p: Page, n: string) =>
  p.getByRole('button', { name: n, exact: true })
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = 'https://127.0.0.1:' + address.port
  const cat = await db.category.create({ data: { name } })
  const dep = await db.department.findFirstOrThrow({
    where: { isActive: true },
  })
  const passwordHash = await bcrypt.hash(password, 10)
  const users = await Promise.all(
    emails.map((email, i) =>
      db.user.create({
        data: {
          email,
          passwordHash,
          role: i === 0 ? 'EMPLOYEE' : i === 1 ? 'ADMIN' : 'IT_SUPPORT',
          fullName: ['Lan Nguyễn', 'Quản trị demo', 'Minh Trần'][i],
          departmentId: dep.id,
        },
      }),
    ),
  )
  const [employee, admin, it] = await Promise.all(
    emails.map(async (email, i) => {
      const p = await browser.newPage({
        ignoreHTTPSErrors: true,
        viewport: { width: 1280, height: 1050 },
      })
      p.setDefaultTimeout(10000)
      await p.goto(origin)
      await p.getByLabel('Email công việc').fill(email)
      await p.getByLabel('Mật khẩu').fill(password)
      await btn(p, 'Đăng nhập →').click()
      if (i === 1) await p.getByText('+ Tạo tài khoản').waitFor()
      await btn(p, 'Yêu cầu của tôi').click()
      const cookies = (await p.context().cookies()).filter((c) =>
        c.name.startsWith('hd_'),
      )
      assert.equal(cookies.length, 2)
      assert.ok(cookies.every((c) => c.secure && c.httpOnly))
      if (i === 0)
        assert.equal((await p.request.get(origin + '/.env')).status(), 404)
      return p
    }),
  )
  const titles = ['Không kết nối được Wi-Fi', 'Máy tính mất kết nối mạng']
  for (const title of titles) {
    await btn(employee, '+ Tạo yêu cầu').click()
    await employee.getByLabel('Tiêu đề').fill(title)
    await employee.getByLabel('Loại sự cố').selectOption(String(cat.id))
    await employee
      .getByLabel('Mô tả')
      .fill('Nhờ IT kiểm tra mạng tại phòng họp tầng 2.')
    await btn(employee, 'Gửi yêu cầu').click()
    await employee.getByText(title, { exact: true }).waitFor()
  }
  await employee.screenshot({ path: 'docs/midterm/create.png', fullPage: true })
  for (const [i, p] of [admin, it].entries()) {
    await p.getByLabel('Phạm vi').selectOption('all')
    await p.getByLabel('Loại sự cố').selectOption(String(cat.id))
    await p.getByLabel('Từ khóa').fill(titles[i])
    await btn(p, 'Tìm kiếm').click()
    if (i === 0) {
      await btn(p, 'Phân công').click()
      await p.getByLabel('Kỹ thuật viên').selectOption(String(users[2].id))
      p.once('dialog', (d) => d.accept())
      await btn(p, 'Xác nhận').click()
    } else await btn(p, 'Tự nhận').click()
    await p
      .getByRole('article')
      .getByText('Minh Trần', { exact: true })
      .waitFor()
    await p.screenshot({
      path: i ? 'docs/midterm/claim.png' : 'docs/midterm/assign.png',
    })
  }
  const rows = await db.ticket.findMany({
    where: {
      categoryId: cat.id,
      assignedToId: users[2].id,
      status: 'ASSIGNED',
    },
    include: { events: true },
  })
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.flatMap((t) => t.events.map((e) => e.action)).sort(), [
    'ASSIGNED',
    'CLAIMED',
    'CREATED',
    'CREATED',
  ])
  console.log(
    'HTTPS local OK: 3 roles, 2 created, assigned, claimed, secure cookies',
  )
} finally {
  await browser.close()
  server.close()
  await db.ticket.deleteMany({ where: { createdBy: { email: emails[0] } } })
  await db.user.deleteMany({ where: { email: { in: emails } } })
  await db.category.deleteMany({ where: { name } })
  await db.$disconnect()
}
