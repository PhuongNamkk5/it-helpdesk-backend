import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('Thiếu DATABASE_URL trong .env')
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) })
try {
  console.log('PostgreSQL OK. Số phòng ban:', await db.department.count())
} finally {
  await db.$disconnect()
}
