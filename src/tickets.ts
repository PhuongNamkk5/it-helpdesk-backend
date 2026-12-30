import { assignments } from './assignments.js'
import { searchTickets } from './ticket-search.js'
import { Router, type ErrorRequestHandler, type RequestHandler } from 'express'
import { Prisma, type Ticket } from '@prisma/client'
import { z } from 'zod'
import { db } from './db.js'

export const tickets = Router()
tickets.use(assignments)
const positive = z.number().int().positive().max(2147483647)
const content = z
  .object({
    title: z.string().trim().min(1).max(180),
    description: z.string().trim().min(1).max(5000),
    categoryId: positive,
    priorityId: positive,
  })
  .strict()
const version = z.object({ version: positive }).strict()
const changes = content
  .partial()
  .extend({ version: positive })
  .refine((data) => Object.keys(data).length > 1)
const include = { category: true, priority: true }
function present(row: Ticket) {
  const year = new Intl.DateTimeFormat('en', {
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(row.createdAt)
  return { ...row, code: 'HD-' + year + '-' + String(row.id).padStart(5, '0') }
}
tickets.get('/', searchTickets)
tickets.get('/mine', async (_req, res) => {
  const rows = await db.ticket.findMany({
    where: { createdById: res.locals.user.id },
    include,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  })
  res.json(rows.map(present))
})
tickets.post('/', async (req, res) => {
  const actorId = res.locals.user.id
  const data = content.parse(req.body)
  const row = await db.ticket.create({
    data: {
      ...data,
      createdById: actorId,
      events: { create: { actorId, action: 'CREATED' } },
    },
    include,
  })
  res.status(201).json(present(row))
})
function modify(cancel: boolean): RequestHandler {
  return async (req, res) => {
    const actorId = res.locals.user.id
    const id = positive.parse(Number(req.params.id))
    const { version: expected, ...fields } = cancel
      ? version.parse(req.body)
      : changes.parse(req.body)
    const current = await db.ticket.findFirst({
      where: { id, createdById: actorId },
      select: { id: true },
    })
    if (!current)
      return res.status(404).json({ error: 'Không tìm thấy yêu cầu.' })
    // Recheck ownership, state and version in the write itself.
    const row = await db.ticket.update({
      where: { id, createdById: actorId, status: 'OPEN', version: expected },
      data: {
        ...fields,
        ...(cancel ? { status: 'CANCELLED' as const } : {}),
        version: { increment: 1 },
        events: {
          create: { actorId, action: cancel ? 'CANCELLED' : 'EDITED' },
        },
      },
      include,
    })
    res.json(present(row))
  }
}
tickets.patch('/:id', modify(false))
tickets.post('/:id/cancel', modify(true))
const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (err instanceof z.ZodError)
    return res.status(422).json({
      error:
        'Kiểm tra nội dung yêu cầu. Không được tự đặt trạng thái hoặc người gửi.',
    })
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2025')
      return res
        .status(409)
        .json({ error: 'Yêu cầu đã thay đổi hoặc không còn mở. Hãy tải lại.' })
    const adapter = err.meta?.driverAdapterError as
      | { cause?: { originalCode?: string } }
      | undefined
    if (
      ['P2003', 'P2004'].includes(err.code) ||
      (err.code === 'P2039' && adapter?.cause?.originalCode === '23514')
    )
      return res.status(422).json({
        error:
          'Hãy mở lại biểu mẫu và chọn loại sự cố, mức ưu tiên còn hoạt động.',
      })
  }
  next(err)
}
tickets.use(errors)
