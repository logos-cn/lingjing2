import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { eventService } from '../services/event-service.js'

export const eventController = {
  async create(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z
      .object({
        title: z.string().trim().min(1).max(120),
        keywords: z.array(z.string()).optional(),
        summary: z.string().optional(),
      })
      .parse(request.body)
    reply.send(await eventService.create(request.authUser.sub, params.novelId, body))
  },

  async list(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const query = z.object({ confirmed: z.enum(['true', 'false']).optional() }).parse(request.query)
    reply.send(
      await eventService.list(
        request.authUser.sub,
        params.novelId,
        query.confirmed == null ? undefined : query.confirmed === 'true',
      ),
    )
  },

  async update(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), eventId: z.string().uuid() }).parse(request.params)
    const body = z
      .object({
        title: z.string().trim().min(1).max(120).optional(),
        keywords: z.array(z.string()).optional(),
        summary: z.string().optional(),
        isConfirmed: z.boolean().optional(),
      })
      .parse(request.body)

    reply.send(
      await eventService.update(request.authUser.sub, params.novelId, params.eventId, {
        title: body.title,
        keywords: body.keywords,
        summary: body.summary,
        is_confirmed: body.isConfirmed,
      }),
    )
  },

  async remove(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), eventId: z.string().uuid() }).parse(request.params)
    await eventService.remove(request.authUser.sub, params.novelId, params.eventId)
    reply.send({ success: true })
  },

  async confirm(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), eventId: z.string().uuid() }).parse(request.params)
    reply.send(await eventService.confirm(request.authUser.sub, params.novelId, params.eventId))
  },
}
