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
try {
  const department = await db.department.findFirstOrThrow({
    where: { isActive: true },
  })
  await db.user.create({
    data: {
      email: admin,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'ADMIN',
      fullName: 'Quản trị thử nghiệm',
      departmentId: department.id,
    },
  })
  const manager = await browser.newPage()
  const client = await browser.newPage({
    viewport: { width: 390, height: 844 },
  })
  await login(manager, admin)
  await button(manager, 'Tạo tài khoản')
    .or(manager.getByText('+ Tạo tài khoản'))
    .first()
    .click()
  await manager.getByLabel('Họ tên').fill('Nguyễn Thị Lan')
  await manager.getByLabel('Email').fill(employee)
  await manager.getByLabel('Mật khẩu ban đầu').fill(password)
  await button(manager, 'Lưu tài khoản').click()
  await manager.getByLabel('Tìm kiếm').fill(employee)
  await login(client, employee)
  await client.getByText(employee, { exact: false }).waitFor()
  await client.screenshot({ path: 'docs/auth/01-profile.png' })
  manager.once('dialog', (d) => d.accept())
  await button(manager, 'Khóa').click()
  await button(manager, 'Mở khóa').waitFor()
  await manager.screenshot({ path: 'docs/auth/02-locked.png' })
  const result = await client.request.get('http://127.0.0.1:5173/api/v1/me')
  assert.equal(result.status(), 401)
  await client
    .getByRole('status')
    .filter({ hasText: 'Phiên đã kết thúc' })
    .waitFor()
  await client.screenshot({ path: 'docs/auth/03-expired.png' })
  console.log(
    'PASS: create account, mobile login, lock, immediate 401, return to login',
  )
} finally {
  await browser.close()
  await db.user.deleteMany({ where: { email: { in: [admin, employee] } } })
  await db.$disconnect()
}
