import { db } from './db.js'
import bcrypt from 'bcryptjs'

try {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD
  if (
    !email ||
    !password ||
    password.length < 10 ||
    Buffer.byteLength(password) > 72
  )
    throw new Error('Cần ADMIN_EMAIL và ADMIN_PASSWORD hợp lệ')
  const department = await db.department.upsert({
    where: { name: 'Công nghệ thông tin' },
    update: {},
    create: { name: 'Công nghệ thông tin' },
  })
  await db.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      fullName: 'Quản trị viên',
      departmentId: department.id,
      role: 'ADMIN',
      passwordHash: await bcrypt.hash(password, 12),
    },
  })
} finally {
  await db.$disconnect()
}
