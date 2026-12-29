import { Router, type ErrorRequestHandler } from 'express'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { db } from './db.js'

const item = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .transform((s) => s.normalize().replace(/\s+/g, ' ')),
  })
  .strict()
const priority = item.extend({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{0,29}$/),
  slaHours: z.number().int().min(1).max(8760),
})
const status = { isActive: z.boolean() }
const idSchema = z.coerce.number().int().positive().max(2147483647)
const kind = z.enum(['departments', 'categories', 'priorities'])
export const catalogs = Router()
catalogs.get('/:kind', async (req, res) => {
  const k = kind.parse(req.params.kind)
  const admin = res.locals.user.role === 'ADMIN'
  const options = {
    where: admin ? {} : { isActive: true },
    orderBy: { id: 'asc' as const },
  }
  const rows =
    k === 'departments'
      ? await db.department.findMany({ ...options, include: { _count: true } })
      : k === 'categories'
        ? await db.category.findMany({ ...options, include: { _count: true } })
        : await db.priority.findMany({ ...options, include: { _count: true } })
  res.json(
    rows.map(({ _count, ...row }) =>
      admin
        ? { ...row, usage: 'users' in _count ? _count.users : _count.tickets }
        : row,
    ),
  )
})
catalogs.use((_req, res, next) => {
  if (res.locals.user.role !== 'ADMIN')
    return res.status(403).json({ error: 'Chỉ quản trị viên được phép.' })
  next()
})
catalogs.post('/:kind', async (req, res) => {
  const k = kind.parse(req.params.kind)
  const row =
    k === 'priorities'
      ? await db.priority.create({ data: priority.parse(req.body) })
      : k === 'categories'
        ? await db.category.create({ data: item.parse(req.body) })
        : await db.department.create({ data: item.parse(req.body) })
  res.status(201).json(row)
})
catalogs.patch('/:kind/:id', async (req, res) => {
  const k = kind.parse(req.params.kind)
  const where = { id: idSchema.parse(req.params.id) }
  const schema = k === 'priorities' ? priority.omit({ code: true }) : item
  const data = schema
    .extend(status)
    .partial()
    .refine((v) => Object.keys(v).length > 0)
    .parse(req.body)
  res.json(
    k === 'priorities'
      ? await db.priority.update({ where, data })
      : k === 'categories'
        ? await db.category.update({ where, data })
        : await db.department.update({ where, data }),
  )
})
catalogs.delete('/:kind/:id', async (req, res) => {
  const k = kind.parse(req.params.kind)
  const where = { id: idSchema.parse(req.params.id) }
  if (k === 'priorities') await db.priority.delete({ where })
  else if (k === 'categories') await db.category.delete({ where })
  else await db.department.delete({ where })
  res.sendStatus(204)
})
const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (err instanceof z.ZodError)
    return res
      .status(400)
      .json({ error: 'Kiểm tra tên, mã danh mục và thời hạn xử lý.' })
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002')
      return res.status(409).json({ error: 'Tên hoặc mã đã tồn tại.' })
    if (err.code === 'P2003')
      return res
        .status(409)
        .json({
          error: 'Danh mục đang được dùng. Bạn chỉ có thể ngừng sử dụng.',
        })
  }
  next(err)
}
catalogs.use(errors)
