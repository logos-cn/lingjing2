import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { extractionService } from '../services/extraction-service.js'

export const extractionController = {
  async activeJobs(request: FastifyRequest, reply: FastifyReply) {
    reply.send(await extractionService.listActiveJobs(request.authUser.sub))
  },

  async trigger(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z.object({
      chapterId: z.string().uuid(),
      triggerType: z.enum(['auto_save', 'manual', 'generation_accept']).default('manual'),
    }).parse(request.body)
    reply.send(await extractionService.trigger(request.authUser.sub, params.novelId, body.chapterId, body.triggerType))
  },

  async manualRun(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z.object({
      entityType: z.enum(['character', 'world_entry', 'event']),
    }).parse(request.body)
    reply.send(await extractionService.runManual(request.authUser.sub, params.novelId, body.entityType))
  },

  async jobs(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    reply.send(await extractionService.listJobs(request.authUser.sub, params.novelId))
  },

  async changes(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    reply.send(await extractionService.listChanges(request.authUser.sub, params.novelId))
  },

  async accept(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), changeId: z.string().uuid() }).parse(request.params)
    const body = z.object({ overrides: z.record(z.string(), z.unknown()).optional() }).parse(request.body)
    reply.send(await extractionService.accept(request.authUser.sub, params.novelId, params.changeId, body.overrides))
  },

  async reject(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), changeId: z.string().uuid() }).parse(request.params)
    reply.send(await extractionService.reject(request.authUser.sub, params.novelId, params.changeId))
  },

  async batch(request: FastifyRequest, reply: FastifyReply, mode: 'accept' | 'reject') {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z.object({ changeIds: z.array(z.string().uuid()).min(1) }).parse(request.body)
    reply.send(await extractionService.batchUpdate(request.authUser.sub, params.novelId, body.changeIds, mode))
  },
}
