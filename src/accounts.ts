import { tickets } from './tickets.js'
import { catalogs } from './catalogs.js'
import {
  Router,
  type RequestHandler,
  type ErrorRequestHandler,
  type Response,
} from 'express'
import { Prisma } from '@prisma/client'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import { randomBytes, createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { db } from './db.js'

const publicFields = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  isActive: true,
  departmentId: true,
  department: { select: { name: true } },
} as const
const profile = z
  .object({ fullName: z.string().trim().min(2).max(100) })
  .strict()
const fields = profile.extend({
  role: z.enum(['ADMIN', 'EMPLOYEE', 'IT_SUPPORT']),
  departmentId: z.number().int().positive(),
  isActive: z.boolean(),
})
const password = z
  .string()
  .min(10)
  .refine((s) => Buffer.byteLength(s) <= 72)
const email = z.string().trim().toLowerCase().email().max(254)
const credentials = z
  .object({ email, password: z.string().min(1).max(100) })
  .strict()
const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex')
const cookie = {
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/api/v1',
}
const week = 7 * 86400000
const secret = () => {
  const key = process.env.JWT_SECRET
  if (!key || key.length < 32) throw new Error('JWT_SECRET')
  return key
}
function access(res: Response, sid: string) {
  res.cookie('hd_access', jwt.sign({ sid }, secret(), { expiresIn: '15m' }), {
    ...cookie,
    maxAge: 900000,
  })
}
function clear(res: Response) {
  res.clearCookie('hd_access', cookie).clearCookie('hd_refresh', cookie)
}
function denied(res: Response) {
  clear(res)
  return res
    .status(401)
    .json({ error: 'Phiên đã hết hạn hoặc tài khoản bị khóa.' })
}
const guard: RequestHandler = async (req, res, next) => {
  let payload
  try {
    payload = jwt.verify(req.cookies.hd_access, secret(), {
      algorithms: ['HS256'],
    })
  } catch {
    return res.status(401).json({ error: 'Cần đăng nhập lại.' })
  }
  if (typeof payload === 'string' || typeof payload.sid !== 'string')
    return denied(res)
  const session = await db.session.findUnique({
    where: { id: payload.sid },
    include: { user: { select: publicFields } },
  })
  if (
    !session?.user.isActive ||
    session.revokedAt ||
    session.expiresAt <= new Date()
  )
    return denied(res)
  res.locals.user = session.user
  next()
}

export const accounts = Router()
accounts.use(cookieParser())
accounts.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (req.method !== 'GET' && req.get('X-Helpdesk') !== '1')
    return res.sendStatus(403)
  next()
})
accounts.post(
  '/auth/login',
  rateLimit({
    windowMs: 60000,
    limit: 15,
    skipSuccessfulRequests: true,
    message: { error: 'Thử lại sau một phút.' },
  }),
  async (req, res) => {
    const input = credentials.parse(req.body)
    const user = await db.user.findUnique({ where: { email: input.email } })
    if (
      !user?.isActive ||
      !(await bcrypt.compare(input.password, user.passwordHash))
    ) {
      return res.status(401).json({
        error: 'Email hoặc mật khẩu không đúng, hoặc tài khoản đã bị khóa.',
      })
    }
    const token = randomBytes(32).toString('hex')
    secret()
    const session = await db.$transaction(async (tx) => {
      // Serialize session creation with account locks and password changes.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`
      const current = await tx.user.findUnique({ where: { id: user.id } })
      if (!current?.isActive || current.passwordHash !== user.passwordHash)
        return null
      return tx.session.create({
        data: {
          userId: user.id,
          tokenHash: digest(token),
          expiresAt: new Date(Date.now() + week),
        },
      })
    })
    if (!session) return denied(res)
    access(res, session.id)
    res.cookie('hd_refresh', token, { ...cookie, maxAge: week }).sendStatus(204)
  },
)
accounts.post('/auth/refresh', async (req, res) => {
  const session = await db.session.findUnique({
    where: { tokenHash: digest(req.cookies.hd_refresh ?? '') },
    include: { user: { select: { isActive: true } } },
  })
  if (
    !session?.user.isActive ||
    session.revokedAt ||
    session.expiresAt <= new Date()
  )
    return denied(res)
  access(res, session.id)
  res.sendStatus(204)
})
accounts.post('/auth/logout', async (req, res) => {
  await db.session.updateMany({
    where: { tokenHash: digest(req.cookies.hd_refresh ?? ''), revokedAt: null },
    data: { revokedAt: new Date() },
  })
  clear(res)
  res.sendStatus(204)
})
accounts.get('/me', guard, (_req, res) => res.json(res.locals.user))
accounts.patch('/me', guard, async (req, res) => {
  const data = profile.parse(req.body)
  res.json(
    await db.user.update({
      where: { id: res.locals.user.id },
      data,
      select: publicFields,
    }),
  )
})
accounts.post('/me/change-password', guard, async (req, res) => {
  const { currentPassword, newPassword } = z
    .object({
      currentPassword: z.string().min(1).max(100),
      newPassword: password,
    })
    .strict()
    .parse(req.body)
  const id = res.locals.user.id
  const user = await db.user.findUniqueOrThrow({ where: { id } })
  if (
    !(await bcrypt.compare(currentPassword, user.passwordHash)) ||
    currentPassword === newPassword
  )
    return res.status(422).json({
      error:
        'Kiểm tra mật khẩu hiện tại và chọn mật khẩu mới khác mật khẩu cũ.',
    })
  const hash = await bcrypt.hash(newPassword, 12)
  await db.$transaction([
    db.user.update({
      where: { id, passwordHash: user.passwordHash },
      data: { passwordHash: hash },
    }),
    db.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ])
  clear(res)
  res.sendStatus(204)
})
accounts.use('/tickets', guard, tickets)
accounts.use('/catalogs', guard, catalogs)
accounts.use('/users', guard, (_req, res, next) => {
  if (res.locals.user.role !== 'ADMIN')
    return res.status(403).json({ error: 'Chỉ quản trị viên được phép.' })
  next()
})
accounts.get('/users', async (_req, res) => {
  const users = await db.user.findMany({
    select: publicFields,
    orderBy: { id: 'asc' },
  })
  const departments = await db.department.findMany({
    where: { isActive: true },
  })
  res.json({ users, departments })
})
accounts.post('/users', async (req, res) => {
  const { password: plain, ...data } = fields
    .extend({ email, password })
    .parse(req.body)
  await db.department.findUniqueOrThrow({
    where: { id: data.departmentId, isActive: true },
  })
  const passwordHash = await bcrypt.hash(plain, 12)
  res.status(201).json(
    await db.user.create({
      data: { ...data, passwordHash },
      select: publicFields,
    }),
  )
})
accounts.patch('/users/:id', async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id)
  const data = fields.partial().parse(req.body)
  if (
    id === res.locals.user.id &&
    (data.isActive === false || (data.role && data.role !== 'ADMIN'))
  )
    return res
      .status(409)
      .json({ error: 'Không thể tự khóa hoặc tự hạ quyền quản trị.' })
  const updated = await db.$transaction(
    async (tx) => {
      if (
        data.isActive === false ||
        (data.role && data.role !== 'IT_SUPPORT')
      ) {
        await tx.$queryRaw`SELECT id FROM users WHERE id=${id} FOR UPDATE`
        if (
          await tx.ticket.findFirst({
            where: {
              assignedToId: id,
              status: { notIn: ['CLOSED', 'CANCELLED'] },
            },
            select: { id: true },
          })
        )
          return null
      }
      if (data.departmentId)
        await tx.department.findUniqueOrThrow({
          where: { id: data.departmentId, isActive: true },
        })
      const account = await tx.user.update({
        where: { id },
        data,
        select: publicFields,
      })
      if (!account.isActive || data.role) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      }
      return account
    },
    { isolationLevel: 'ReadCommitted' },
  )
  if (!updated)
    return res
      .status(409)
      .json({
        error:
          'Hãy giao lại các ticket đang phụ trách trước khi khóa hoặc đổi vai trò.',
      })
  res.json(updated)
})
const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof z.ZodError)
    return res
      .status(422)
      .json({ error: 'Kiểm tra email, tên, vai trò và độ dài mật khẩu.' })
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002')
      return res.status(409).json({ error: 'Email đã được sử dụng.' })
    if (err.code === 'P2025')
      return res.status(404).json({ error: 'Không tìm thấy dữ liệu.' })
    if (err.code === 'P2034')
      return res
        .status(409)
        .json({ error: 'Dữ liệu vừa thay đổi. Vui lòng thử lại.' })
  }
  res.status(500).json({
    error: 'Không thể xử lý. Kiểm tra cấu hình máy chủ và PostgreSQL.',
  })
}
accounts.use(handleError)
