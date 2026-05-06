import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { worldbookService } from '../services/worldbook-service.js'

export const worldbookController = {
  async create(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z
      .object({
        category: z.string().min(1).max(50),
        name: z.string().min(1).max(100),
        keywords: z.array(z.string()).optional(),
        content: z.string().optional(),
      })
      .parse(request.body)
    reply.send(await worldbookService.create(request.authUser.sub, params.novelId, body))
  },

  async list(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const query = z.object({
      confirmed: z.enum(['true', 'false']).optional(),
      category: z.string().optional(),
    }).parse(request.query)
    reply.send(
      await worldbookService.list(request.authUser.sub, params.novelId, {
        confirmed: query.confirmed == null ? undefined : query.confirmed === 'true',
        category: query.category,
      }),
    )
  },

  async update(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), entryId: z.string().uuid() }).parse(request.params)
    const body = z
      .object({
        category: z.string().optional(),
        name: z.string().optional(),
        keywords: z.array(z.string()).optional(),
        content: z.string().optional(),
        is_confirmed: z.boolean().optional(),
      })
      .parse(request.body)
    reply.send(await worldbookService.update(request.authUser.sub, params.novelId, params.entryId, body))
  },

  async remove(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), entryId: z.string().uuid() }).parse(request.params)
    await worldbookService.remove(request.authUser.sub, params.novelId, params.entryId)
    reply.send({ success: true })
  },

  async confirm(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), entryId: z.string().uuid() }).parse(request.params)
    reply.send(await worldbookService.confirm(request.authUser.sub, params.novelId, params.entryId))
  },

  async assist(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z.object({
      message: z.string().min(1).max(4000),
    }).parse(request.body)
    reply.send(await worldbookService.assist(request.authUser.sub, params.novelId, body.message))
  },
}
