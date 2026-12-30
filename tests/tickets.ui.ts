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

const name = 'Mạng nội bộ · ' + tag
const page = await browser.newPage()
const other = await browser.newPage()
const base = 'http://127.0.0.1:5173/api/v1/tickets'
const headers = { 'X-Helpdesk': '1' }
const click = (s: string) => button(page, s).click()
try {
  const dep = await db.department.findFirstOrThrow({
    where: { isActive: true },
  })
  const category = await db.category.create({ data: { name } })
  const passwordHash = await bcrypt.hash(password, 10)
  for (const email of [employee, admin])
    await db.user.create({
      data: {
        email,
        passwordHash,
        fullName: 'Nguyễn Thị Lan',
        departmentId: dep.id,
        role: email === admin ? 'ADMIN' : 'EMPLOYEE',
      },
    })
  await login(page, employee)
  await login(other, admin)
  await click('Yêu cầu của tôi')
  await click('+ Tạo yêu cầu')
  await page.getByLabel('Tiêu đề').fill('Không kết nối được Wi-Fi')
  await page.getByLabel('Loại sự cố').selectOption(String(category.id))
  await page
    .getByLabel('Mô tả')
    .fill('Máy tính tại phòng họp tầng 3 mất kết nối từ 9 giờ sáng.')
  await page.screenshot({ path: 'docs/fr04/create.png', fullPage: true })
  await click('Gửi yêu cầu')
  await button(page, 'Sửa').waitFor()
  const ticket = await db.ticket.findFirstOrThrow({
    where: { categoryId: category.id },
  })
  assert.equal(ticket.status, 'OPEN')
  const url = base + '/' + ticket.id
  const patch = (p: Page, data: object) =>
    p.request.patch(url, { headers, data })
  const cancel = (p: Page, version: number) =>
    p.request.post(url + '/cancel', { headers, data: { version } })
  assert.equal(
    (await patch(other, { version: 1, title: 'Sai chủ' })).status(),
    404,
  )
  assert.equal((await cancel(other, 1)).status(), 404)
  assert.equal(
    (
      await patch(page, {
        version: 1,
        status: 'CLOSED',
        title: 'Sai trạng thái',
      })
    ).status(),
    422,
  )
  const data = {
    title: ticket.title,
    description: ticket.description,
    priorityId: ticket.priorityId,
    categoryId: category.id,
  }
  assert.equal(
    (
      await page.request.post(base, {
        headers,
        data: { ...data, status: 'CLOSED' },
      })
    ).status(),
    422,
  )
  await click('Sửa')
  await page.getByLabel('Tiêu đề').fill('Mất Wi-Fi tại phòng họp tầng 3')
  await click('Lưu thay đổi')
  await page.getByText('Mất Wi-Fi tại phòng họp tầng 3').waitFor()
  await page.screenshot({ path: 'docs/fr04/open.png', fullPage: true })
  assert.equal((await cancel(page, 1)).status(), 409)
  page.once('dialog', (d) => d.accept())
  await click('Hủy yêu cầu')
  await page.getByRole('article').getByText('Đã hủy', { exact: true }).waitFor()
  await page.screenshot({ path: 'docs/fr04/cancelled.png', fullPage: true })
  assert.equal(await button(page, 'Sửa').count(), 0)
  assert.equal((await patch(page, { version: 3, title: 'Sai' })).status(), 409)
  assert.equal((await cancel(page, 3)).status(), 409)
  const events = await db.ticketEvent.findMany({
    where: { ticketId: ticket.id },
    orderBy: { id: 'asc' },
  })
  assert.deepEqual(
    events.map((e) => e.action),
    ['CREATED', 'EDITED', 'CANCELLED'],
  )
  const assigned = await db.ticket.create({
    data: { ...data, createdById: ticket.createdById, status: 'ASSIGNED' },
  })
  const assignedUrl = base + '/' + assigned.id
  assert.equal(
    (
      await page.request.patch(assignedUrl, {
        headers,
        data: { version: 1, title: 'Sai' },
      })
    ).status(),
    409,
  )
  assert.equal(
    (
      await page.request.post(assignedUrl + '/cancel', {
        headers,
        data: { version: 1 },
      })
    ).status(),
    409,
  )
  await db.category.update({
    where: { id: category.id },
    data: { isActive: false },
  })
  const invalid = await page.request.post(base, { headers, data })
  assert.equal(invalid.status(), 422)
  console.log('FR-04 OK')
} finally {
  await browser.close()
  await db.ticket.deleteMany({ where: { createdBy: { email: employee } } })
  await db.user.deleteMany({ where: { email: { in: [admin, employee] } } })
  await db.category.deleteMany({ where: { name } })
  await db.$disconnect()
}
