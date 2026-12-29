import { chromium, type Page } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { db } from '../src/db.js'
import assert from 'node:assert/strict'

const tag = randomUUID().slice(0, 8)
const admin = 'admin.' + tag + '@example.test'
const employee = 'lan.' + tag + '@example.test'
const password = randomUUID()
const browser = await chromium.launch({ channel: 'chrome' })
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
async function login(page: Page, email: string) {
  page.setDefaultTimeout(12000)
  await page.goto('http://127.0.0.1:5173')
  await page.getByLabel('Email công việc').fill(email)
  await page.getByLabel('Mật khẩu').fill(password)
  await button(page, 'Đăng nhập →').click()
  await button(page, 'Đăng xuất').waitFor()
}

const name = 'Kết nối mạng · ' + tag
const dept = 'Vận hành · ' + tag
const code = 'TEST_' + tag.toUpperCase()
const base = 'http://127.0.0.1:5173/api/v1/catalogs/'
const headers = { 'X-Helpdesk': '1' }
const page = await browser.newPage()
const client = await browser.newPage()
const click = (s: string) => button(page, s).click()
const row = (s: string) => page.getByRole('row').filter({ hasText: s })
try {
  const dep = await db.department.create({ data: { name: dept } })
  const passwordHash = await bcrypt.hash(password, 10)
  const user = await db.user.create({
    data: {
      email: admin,
      passwordHash,
      role: 'ADMIN',
      fullName: 'Quản trị thử nghiệm',
      departmentId: dep.id,
    },
  })
  await db.user.create({
    data: {
      email: employee,
      passwordHash,
      fullName: 'Lan',
      departmentId: dep.id,
    },
  })
  await login(page, admin)
  await login(client, employee)
  await click('Danh mục')
  await row(dept).waitFor()
  assert.equal(await row(dept).getByText('Xóa').count(), 0)
  assert.equal(
    (
      await client.request.post(base + 'categories', {
        headers,
        data: { name },
      })
    ).status(),
    403,
  )
  await click('Mức ưu tiên')
  await page.getByText('URGENT', { exact: true }).waitFor()
  await page.screenshot({
    path: 'docs/catalogs/priorities.png',
    fullPage: true,
  })
  const response = await page.request.post(base + 'priorities', {
    headers,
    data: { name: 'Ưu tiên ' + tag, code, slaHours: 6 },
  })
  assert.equal(response.status(), 201)
  const priority = await response.json()
  await click('Loại sự cố')
  await click('+ Thêm loại sự cố')
  await page.getByLabel('Tên loại sự cố').fill(name)
  await click('Lưu')
  await row(name).waitFor()
  const category = await db.category.findUniqueOrThrow({ where: { name } })
  assert.equal(
    (
      await page.request.post(base + 'categories', {
        headers,
        data: { name: name.toUpperCase() },
      })
    ).status(),
    409,
  )
  const data = {
    title: 'Mất kết nối',
    description: 'Không thể truy cập mạng',
    categoryId: category.id,
    priorityId: priority.id,
    createdById: user.id,
  }
  const ticket = await db.ticket.create({ data })
  await click('Phòng ban')
  await row(dept).waitFor()
  await click('Loại sự cố')
  await row(name).getByText('Ngừng sử dụng').click()
  await row(name).getByText('Đã ngừng').waitFor()
  assert.equal(await row(name).getByText('Xóa').count(), 0)
  await page.screenshot({ path: 'docs/catalogs/disabled.png', fullPage: true })
  for (const [kind, id] of [
    ['categories', category.id],
    ['priorities', priority.id],
    ['departments', dep.id],
  ] as const) {
    const url = base + kind + '/' + id
    assert.equal((await page.request.delete(url, { headers })).status(), 409)
    assert.equal(
      (
        await page.request.patch(url, { headers, data: { isActive: false } })
      ).status(),
      200,
    )
    const active = await (await client.request.get(base + kind)).json()
    assert.ok(!active.some((r: { id: number }) => r.id === id))
    assert.equal((await page.request.delete(url, { headers })).status(), 409)
  }
  await assert.rejects(db.ticket.create({ data }))
  assert.equal(
    (await db.ticket.findUniqueOrThrow({ where: { id: ticket.id } }))
      .categoryId,
    category.id,
  )
  await row(name).getByText('Kích hoạt').click()
  await row(name).getByText('Hoạt động').waitFor()
  await assert.rejects(db.ticket.create({ data }))
  await db.ticket.delete({ where: { id: ticket.id } })
  assert.equal(
    (
      await page.request.delete(base + 'categories/' + category.id, { headers })
    ).status(),
    204,
  )
  console.log('FR-03 OK')
} finally {
  await browser.close()
  await db.ticket.deleteMany({ where: { createdBy: { email: admin } } })
  await db.user.deleteMany({ where: { email: { in: [admin, employee] } } })
  await db.department.deleteMany({ where: { name: dept } })
  await db.category.deleteMany({
    where: { name: { in: [name, name.toUpperCase()] } },
  })
  await db.priority.deleteMany({ where: { code } })
  await db.$disconnect()
}
