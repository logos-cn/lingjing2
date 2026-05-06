import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { characterService } from '../services/character-service.js'

export const characterController = {
  async create(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z.object({
      name: z.string().min(1).max(100),
      aliases: z.array(z.string()).optional(),
      description: z.string().optional(),
      personality: z.string().optional(),
      relationships: z.array(z.object({
        target: z.string(),
        relation: z.string(),
        detail: z.string().optional(),
      })).optional(),
      arcSummary: z.string().optional(),
      firstAppear: z.string().nullable().optional(),
      lastAppear: z.string().nullable().optional(),
      status: z.enum(['active', 'deceased', 'departed', 'unknown']).optional(),
      extraProfile: z.record(z.string(), z.string()).optional(),
      fieldLocks: z.record(z.string(), z.boolean()).optional(),
    }).parse(request.body)
    reply.send(await characterService.create(request.authUser.sub, params.novelId, body))
  },

  async list(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const query = z.object({ confirmed: z.enum(['true', 'false']).optional() }).parse(request.query)
    reply.send(
      await characterService.list(
        request.authUser.sub,
        params.novelId,
        query.confirmed == null ? undefined : query.confirmed === 'true',
      ),
    )
  },

  async update(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), characterId: z.string().uuid() }).parse(request.params)
    const body = z.object({
      name: z.string().optional(),
      aliases: z.array(z.string()).optional(),
      description: z.string().optional(),
      personality: z.string().optional(),
      relationships: z.array(z.object({
        target: z.string(),
        relation: z.string(),
        detail: z.string().optional(),
      })).optional(),
      arc_summary: z.string().optional(),
      first_appear: z.string().nullable().optional(),
      last_appear: z.string().nullable().optional(),
      status: z.enum(['active', 'deceased', 'departed', 'unknown']).optional(),
      is_confirmed: z.boolean().optional(),
      extraProfile: z.record(z.string(), z.string()).optional(),
      fieldLocks: z.record(z.string(), z.boolean()).optional(),
    }).parse(request.body)
    reply.send(await characterService.update(request.authUser.sub, params.novelId, params.characterId, body))
  },

  async remove(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), characterId: z.string().uuid() }).parse(request.params)
    await characterService.remove(request.authUser.sub, params.novelId, params.characterId)
    reply.send({ success: true })
  },

  async confirm(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), characterId: z.string().uuid() }).parse(request.params)
    reply.send(await characterService.confirm(request.authUser.sub, params.novelId, params.characterId))
  },

  async relationships(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    reply.send(await characterService.relationships(request.authUser.sub, params.novelId))
  },
}
