import { Prisma, TicketStatus } from '@prisma/client'
import type { RequestHandler } from 'express'
import { z } from 'zod'
import { db } from './db.js'

const id = z.coerce.number().int().positive().max(2147483647)
const filters = z
  .object({
    q: z.string().trim().max(150).default(''),
    scope: z.enum(['mine', 'all', 'assigned']).default('mine'),
    status: z.nativeEnum(TicketStatus).optional(),
    categoryId: id.optional(),
    priorityId: id.optional(),
    sort: z.enum(['newest', 'oldest', 'updated', 'priority']).default('newest'),
    page: z.coerce.number().int().min(1).max(1000000).default(1),
    size: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict()
const sql = Prisma.sql
const orders = {
  newest: sql`t.created_at DESC,t.id DESC`,
  oldest: sql`t.created_at ASC,t.id ASC`,
  updated: sql`t.updated_at DESC,t.id DESC`,
  priority: sql`p.sla_hours ASC,t.created_at DESC,t.id DESC`,
}
export const searchTickets: RequestHandler = async (req, res) => {
  const parsed = filters.safeParse(req.query)
  if (!parsed.success)
    return res
      .status(400)
      .json({ error: 'Bộ lọc hoặc phân trang không hợp lệ.' })
  const f = parsed.data
  const user = res.locals.user
  const conditions: Prisma.Sql[] = [sql`TRUE`]
  if (f.scope === 'mine') conditions.push(sql`t.created_by_id=${user.id}`)
  else if (!['ADMIN', 'IT_SUPPORT'].includes(user.role))
    return res
      .status(403)
      .json({ error: 'Bạn chỉ có thể xem yêu cầu của mình.' })
  if (f.scope === 'assigned') conditions.push(sql`t.assigned_to_id=${user.id}`)
  if (f.status) conditions.push(sql`t.status=${f.status}::"TicketStatus"`)
  if (f.categoryId) conditions.push(sql`t.category_id=${f.categoryId}`)
  if (f.priorityId) conditions.push(sql`t.priority_id=${f.priorityId}`)
  const code = sql`'HD-' || to_char(t.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh','YYYY') || '-' || lpad(t.id::text,greatest(5,length(t.id::text)),'0')`
  if (f.q) {
    const term = f.q.normalize().toLowerCase()
    conditions.push(sql`(strpos(lower(t.title COLLATE catalog_unicode),${term})>0
 OR strpos(lower(t.description COLLATE catalog_unicode),${term})>0
 OR strpos(lower(${code}),${term})>0)`)
  }
  const where = Prisma.join(conditions, ' AND ')
  const result = await db.$transaction(
    async (tx) => {
      const [count] = await tx.$queryRaw<
        { total: number }[]
      >`SELECT count(*)::int AS total FROM tickets t WHERE ${where}`
      const pages = Math.max(1, Math.ceil(count.total / f.size))
      const page = Math.min(f.page, pages)
      const items = await tx.$queryRaw`
 SELECT t.id,t.assigned_to_id AS "assignedToId",tech.full_name AS "assignedName",${code} AS code,t.title,t.description,t.version,t.status::text AS status,
 t.created_at AS "createdAt",t.created_by_id AS "createdById",u.full_name AS "creatorName",
 json_build_object('id',c.id,'name',c.name,'isActive',c.is_active) AS category,
 json_build_object('id',p.id,'name',p.name,'isActive',p.is_active,'code',p.code) AS priority
 FROM tickets t JOIN users u ON u.id=t.created_by_id
 LEFT JOIN users tech ON tech.id=t.assigned_to_id
 JOIN categories c ON c.id=t.category_id JOIN priorities p ON p.id=t.priority_id
 WHERE ${where} ORDER BY ${orders[f.sort]} LIMIT ${f.size} OFFSET ${(page - 1) * f.size}`
      return { items, total: count.total, page, pages, size: f.size }
    },
    { isolationLevel: 'RepeatableRead' },
  )
  res.json(result)
}
