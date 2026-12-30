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

const support = 'it.' + tag + '@example.test'
const name = 'Wi-Fi văn phòng · ' + tag
const page = await browser.newPage()
const other = await browser.newPage()
const it = await browser.newPage()
const base = 'http://127.0.0.1:5173/api/v1/tickets?'
async function get(p: Page, query: string, status = 200) {
  const response = await p.request.get(base + query)
  assert.equal(
    response.status(),
    status,
    query + ' actual ' + response.status(),
  )
  return response.json()
}
const emails = [employee, admin, support]
try {
  const dep = await db.department.findFirstOrThrow({
    where: { isActive: true },
  })
  const cat = await db.category.create({ data: { name } })
  const levels = await db.priority.findMany({
    where: { isActive: true },
    orderBy: { slaHours: 'asc' },
  })
  assert.ok(levels.length >= 2)
  const passwordHash = await bcrypt.hash(password, 10)
  const users = []
  for (const [i, email] of emails.entries())
    users.push(
      await db.user.create({
        data: {
          email,
          passwordHash,
          departmentId: dep.id,
          fullName: ['Nguyễn Thị Lan', 'Trần Anh Tuấn', 'Lê Văn Minh'][i],
          role: i === 0 ? 'EMPLOYEE' : i === 1 ? 'ADMIN' : 'IT_SUPPORT',
        },
      }),
    )
  const titles = [
    'Không thể kết nối Wi-Fi phòng họp',
    'Mạng chập chờn tại quầy lễ tân',
    'Máy tính không nhận mạng',
    'Cần hỗ trợ cấu hình Wi-Fi',
    'Mất kết nối sau khi đổi mật khẩu',
  ]
  await db.ticket.createMany({
    data: Array.from({ length: 1000 }, (_, i) => ({
      createdById: users[i % 2].id,
      categoryId: cat.id,
      priorityId: levels[i % 3 === 0 ? 0 : levels.length - 1].id,
      title: titles[i % 5],
      description: 'Kiểm tra kết nối tại tầng ' + ((i % 9) + 1) + ' · ' + tag,
      createdAt: new Date(Date.now() - (1000 - i) * 60000),
      status: i % 4 === 0 ? ('CANCELLED' as const) : ('OPEN' as const),
    })),
  })
  await login(page, employee)
  await login(other, admin)
  await login(it, support)
  const scope = 'scope=all&categoryId=' + cat.id
  const mine = await get(page, '')
  assert.equal(mine.total, 500)
  assert.ok(
    mine.items.every(
      (r: { createdById: number }) => r.createdById === users[0].id,
    ),
  )
  await get(page, 'scope=all', 403)
  await get(page, 'createdById=' + users[1].id, 400)
  await get(page, 'size=501', 400)
  const all = await get(other, scope)
  assert.equal(all.total, 1000)
  assert.equal((await get(it, scope)).total, 1000)
  assert.equal((await get(page, 'q=' + all.items[0].code)).total, 0)
  assert.equal((await get(page, 'q=' + mine.items[0].code)).total, 1)
  assert.equal(
    (await get(page, 'q=' + encodeURIComponent('CHẬP CHỜN'))).total,
    100,
  )
  assert.equal((await get(page, 'status=CANCELLED')).total, 250)
  const oldest = await get(other, scope + '&sort=oldest&size=5')
  assert.equal(
    oldest.items[0].id,
    (await get(other, scope + '&page=200&size=5')).items[4].id,
  )
  assert.equal(
    (await get(other, scope + '&sort=priority')).items[0].priority.id,
    levels[0].id,
  )
  assert.equal(
    (await get(other, scope + '&priorityId=' + levels[0].id)).total,
    334,
  )
  const times = []
  for (let i = 0; i < 30; i++) {
    const start = performance.now()
    const r = await get(
      it,
      'scope=all&size=10&page=' + ((i % 10) + 1) + (i % 2 ? '&q=' + tag : ''),
    )
    times.push(performance.now() - start)
    assert.equal(r.items.length, 10)
  }
  times.sort((a, b) => a - b)
  console.log(
    '30 requests ms median',
    ((times[14] + times[15]) / 2).toFixed(1),
    'p95',
    times[28].toFixed(1),
    'max',
    times[29].toFixed(1),
  )
  await button(page, 'Yêu cầu của tôi').click()
  await page.getByText('1–10 / 500 yêu cầu', { exact: true }).waitFor()
  await button(page, 'Sau').click()
  await page.getByText('11–20 / 500 yêu cầu', { exact: true }).waitFor()
  await page.getByLabel('Từ khóa').fill('Wi-Fi')
  await page.getByLabel('Trạng thái').selectOption('OPEN')
  await button(page, 'Tìm kiếm').click()
  await page.getByText('1–10 / 100 yêu cầu', { exact: true }).waitFor()
  await page.screenshot({ path: 'docs/fr05/employee.png' })
  await button(it, 'Yêu cầu của tôi').click()
  await it.getByLabel('Phạm vi').selectOption('all')
  await it.getByLabel('Loại sự cố').selectOption(String(cat.id))
  await button(it, 'Tìm kiếm').click()
  await it.getByText('1–10 / 1000 yêu cầu', { exact: true }).waitFor()
  assert.equal(await button(it, 'Sửa').count(), 0)
  await it.screenshot({ path: 'docs/fr05/queue.png' })
  console.log('FR-05 OK')
} finally {
  await browser.close()
  await db.ticket.deleteMany({
    where: { createdBy: { email: { in: emails } } },
  })
  await db.user.deleteMany({ where: { email: { in: emails } } })
  await db.category.deleteMany({ where: { name } })
  await db.$disconnect()
}
