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

const base = 'http://127.0.0.1:5173/api/v1'
const headers = { 'X-Helpdesk': '1' }
const emails = [
  admin,
  employee,
  ...['minh', 'an', 'mai'].map((n) => n + tag + '@example.test'),
]
const pages = await Promise.all(
  emails.map(() =>
    browser.newPage({ viewport: { width: 1280, height: 1000 } }),
  ),
)
const [manager, client, ...team] = pages
const name = 'Hỗ trợ mạng · ' + tag
try {
  const dep = await db.department.findFirstOrThrow({
    where: { isActive: true },
  })
  const cat = await db.category.create({ data: { name } })
  const priority = await db.priority.findFirstOrThrow({
    where: { isActive: true },
  })
  const passwordHash = await bcrypt.hash(password, 10)
  const users = await Promise.all(
    emails.map((email, i) =>
      db.user.create({
        data: {
          email,
          passwordHash,
          departmentId: dep.id,
          fullName: ['Nguyễn Hà', 'Trần Lan', 'Lê Minh', 'Ngọc An', 'Vũ Mai'][
            i
          ],
          role: i === 0 ? 'ADMIN' : i === 1 ? 'EMPLOYEE' : 'IT_SUPPORT',
        },
      }),
    ),
  )
  await Promise.all(pages.map((p, i) => login(p, emails[i])))
  const technicians = users.slice(2)
  const create = (title: string) =>
    db.ticket.create({
      data: {
        createdById: users[1].id,
        title,
        description: 'Máy tính không kết nối được mạng tại phòng họp.',
        categoryId: cat.id,
        priorityId: priority.id,
      },
    })
  const post = (page: Page, id: number, action: string, data: object) =>
    page.request.post(base + '/tickets/' + id + '/' + action, { headers, data })
  const ticket = await create('Mất kết nối tại tầng 2')
  assert.equal(
    (await post(client, ticket.id, 'claim', { version: 1 })).status(),
    403,
  )
  assert.equal(
    (
      await post(team[0], ticket.id, 'assign', {
        version: 1,
        assignedToId: users[2].id,
      })
    ).status(),
    403,
  )
  assert.equal(
    (
      await post(manager, ticket.id, 'assign', {
        version: 1,
        assignedToId: users[1].id,
      })
    ).status(),
    422,
  )
  for (let n = 0; n < 10; n++) {
    const trial = await create('Kiểm tra đồng thời ' + n)
    const responses = await Promise.all(
      team.map((p) => post(p, trial.id, 'claim', { version: 1 })),
    )
    const statuses = responses.map((r) => r.status())
    assert.deepEqual([...statuses].sort(), [200, 409, 409])
    const winner = technicians[statuses.indexOf(200)]
    const saved = await db.ticket.findUniqueOrThrow({
      where: { id: trial.id },
      include: { events: true },
    })
    assert.equal(saved.assignedToId, winner.id)
    assert.equal(saved.status, 'ASSIGNED')
    assert.equal(saved.version, 2)
    assert.equal(saved.events.length, 1)
    assert.equal(saved.events[0].actorId, winner.id)
    assert.equal(saved.events[0].action, 'CLAIMED')
  }
  console.log(
    '10 rounds x 3 simultaneous claims: 10 winners, 20 conflicts, 10 events',
  )
  async function show(p: Page) {
    await button(p, 'Yêu cầu của tôi').click()
    await p.getByLabel('Phạm vi').selectOption('all')
    await p.getByLabel('Loại sự cố').selectOption(String(cat.id))
    await p.getByLabel('Từ khóa').fill(ticket.title)
    await button(p, 'Tìm kiếm').click()
    await p.getByText(ticket.title, { exact: true }).waitFor()
  }
  await show(team[0])
  await team[0].screenshot({ path: 'docs/fr06/claim.png' })
  await button(team[0], 'Tự nhận').click()
  await team[0].getByText('Lê Minh', { exact: true }).waitFor()
  const lock = await manager.request.patch(base + '/users/' + users[2].id, {
    headers,
    data: { isActive: false },
  })
  assert.equal(lock.status(), 409)
  await show(manager)
  await button(manager, 'Giao lại').click()
  await manager.getByLabel('Kỹ thuật viên').selectOption(String(users[3].id))
  await manager.screenshot({ path: 'docs/fr06/reassign.png' })
  manager.once('dialog', (d) => d.accept())
  await button(manager, 'Xác nhận').click()
  await manager.getByText('Ngọc An', { exact: true }).waitFor()
  await manager.screenshot({ path: 'docs/fr06/assigned.png' })
  const history = await db.ticketEvent.findMany({
    where: { ticketId: ticket.id },
    orderBy: { id: 'asc' },
  })
  assert.deepEqual(
    history.map((e) => e.action),
    ['CLAIMED', 'REASSIGNED'],
  )
  assert.equal(history[1].previousAssigneeId, users[2].id)
  assert.equal(history[1].assigneeId, users[3].id)
  const list = await (
    await team[1].request.get(
      base + '/tickets?scope=assigned&categoryId=' + cat.id + '&size=50',
    )
  ).json()
  assert.ok(list.items.some((r: { id: number }) => r.id === ticket.id))
  assert.ok(
    list.items.every(
      (r: { assignedToId: number }) => r.assignedToId === users[3].id,
    ),
  )
  const direct = await create('Admin phân công')
  assert.equal(
    (
      await post(manager, direct.id, 'assign', {
        version: 1,
        assignedToId: users[4].id,
      })
    ).status(),
    200,
  )
  assert.equal(
    (await post(team[0], direct.id, 'claim', { version: 2 })).status(),
    409,
  )
  await db.ticket.update({
    where: { id: direct.id },
    data: { status: 'IN_PROGRESS' },
  })
  const moved = await post(manager, direct.id, 'assign', {
    version: 2,
    assignedToId: users[3].id,
  })
  assert.equal((await moved.json()).status, 'IN_PROGRESS')
  console.log('FR-06 OK')
} finally {
  await browser.close()
  await db.ticket.deleteMany({ where: { createdBy: { email: employee } } })
  await db.user.deleteMany({ where: { email: { in: emails } } })
  await db.category.deleteMany({ where: { name } })
  await db.$disconnect()
}
