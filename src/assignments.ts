import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import { db } from './db.js'
export const assignments = Router()
const idSchema = z.number().int().positive().max(2147483647)
const claim = z.object({ version: idSchema }).strict()
const assign = claim.extend({ assignedToId: idSchema })
assignments.get('/technicians', async (_req, res) => {
  if (res.locals.user.role !== 'ADMIN')
    return res.status(403).json({ error: 'Chỉ Admin được phân công.' })
  res.json(
    await db.user.findMany({
      where: { role: 'IT_SUPPORT', isActive: true },
      select: { id: true, fullName: true, email: true },
      orderBy: { fullName: 'asc' },
    }),
  )
})
function change(self: boolean): RequestHandler {
  return async (req, res) => {
    const actor = res.locals.user
    if (actor.role !== (self ? 'IT_SUPPORT' : 'ADMIN'))
      return res
        .status(403)
        .json({ error: 'Bạn không có quyền thực hiện thao tác này.' })
    const id = idSchema.parse(Number(req.params.id))
    const { version, assignedToId } = self
      ? { ...claim.parse(req.body), assignedToId: actor.id as number }
      : assign.parse(req.body)
    const result = await db.$transaction(async (tx) => {
      // Keep the technician active until this transaction commits.
      const users = await tx.$queryRaw<
        { id: number }[]
      >`SELECT id FROM users WHERE id=${assignedToId} AND is_active AND role='IT_SUPPORT' FOR SHARE`
      if (!users.length)
        return {
          status: 422,
          body: { error: 'Hãy chọn kỹ thuật viên đang hoạt động.' },
        }
      const ticket = await tx.ticket.findUnique({
        where: { id },
        select: { assignedToId: true, status: true, version: true },
      })
      if (!ticket)
        return { status: 404, body: { error: 'Không tìm thấy ticket.' } }
      const conflict = {
        status: 409,
        body: {
          error:
            'Ticket đã thay đổi hoặc không thể nhận. Vui lòng kiểm tra lại người phụ trách.',
        },
      }
      const first = ticket.status === 'OPEN'
      if (
        ticket.version !== version ||
        ticket.assignedToId === assignedToId ||
        (first
          ? ticket.assignedToId !== null
          : self ||
            ![
              'ASSIGNED',
              'IN_PROGRESS',
              'PENDING',
              'REOPENED',
              'RESOLVED',
            ].includes(ticket.status))
      )
        return conflict
      const status = first ? 'ASSIGNED' : ticket.status
      const updated = await tx.ticket.updateMany({
        where: {
          id,
          version,
          status: ticket.status,
          assignedToId: ticket.assignedToId,
        },
        data: { assignedToId, status, version: { increment: 1 } },
      })
      if (updated.count !== 1) return conflict
      await tx.ticketEvent.create({
        data: {
          ticketId: id,
          actorId: actor.id,
          previousAssigneeId: ticket.assignedToId,
          assigneeId: assignedToId,
          action: self ? 'CLAIMED' : first ? 'ASSIGNED' : 'REASSIGNED',
        },
      })
      return {
        status: 200,
        body: { id, status, assignedToId, version: version + 1 },
      }
    })
    res.status(result.status).json(result.body)
  }
}
assignments.post('/:id/claim', change(true))
assignments.post('/:id/assign', change(false))
