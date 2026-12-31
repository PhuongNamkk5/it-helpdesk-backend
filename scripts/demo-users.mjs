import bcrypt from 'bcryptjs'
import { db } from '../dist/db.js'

if (process.env.RENDER !== 'true' || process.env.NODE_ENV !== 'production')
  throw new Error('Render demo only')
const profiles = [
  ['ADMIN', 'Quản trị demo', 'admin', 'DEMO_ADMIN_PASSWORD'],
  ['IT_SUPPORT', 'Kỹ thuật viên demo', 'it', 'DEMO_IT_PASSWORD'],
  ['EMPLOYEE', 'Nhân viên demo', 'employee', 'DEMO_EMPLOYEE_PASSWORD'],
]
try {
  const users = await Promise.all(
    profiles.map(async ([role, fullName, id, key]) => {
      const password = process.env[key]
      if (!password || password.length < 16 || Buffer.byteLength(password) > 72)
        throw Error('Invalid ' + key)
      return {
        role,
        fullName,
        email: id + '@helpdesk.example',
        passwordHash: await bcrypt.hash(password, 12),
      }
    }),
  )
  await db.$transaction(async (tx) => {
    const dept = await tx.department.upsert({
      where: { name: 'Demo' },
      update: {},
      create: { name: 'Demo' },
    })
    await tx.category.upsert({
      where: { name: 'Mạng văn phòng' },
      update: {},
      create: { name: 'Mạng văn phòng' },
    })
    for (const user of users)
      await tx.user.upsert({
        where: { email: user.email },
        update: {},
        create: { ...user, departmentId: dept.id },
      })
  })
} finally {
  await db.$disconnect()
}
