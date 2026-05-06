import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { chapterService } from '../services/chapter-service.js'

export const chapterController = {
  async create(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z.object({
      title: z.string().min(1).max(200),
      plotDirective: z.string().optional(),
    }).parse(request.body)
    reply.send(await chapterService.create(request.authUser.sub, params.novelId, body))
  },

  async list(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    reply.send(await chapterService.list(request.authUser.sub, params.novelId))
  },

  async get(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), chapterId: z.string().uuid() }).parse(request.params)
    reply.send(await chapterService.get(request.authUser.sub, params.novelId, params.chapterId))
  },

  async update(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), chapterId: z.string().uuid() }).parse(request.params)
    const body = z.object({
      title: z.string().min(1).max(200).optional(),
      content: z.string().optional(),
      plotDirective: z.string().optional(),
      status: z.enum(['outline', 'generating', 'draft', 'polished', 'final']).optional(),
      triggerType: z.enum(['manual_save', 'auto_save']).optional(),
      generationLog: z.record(z.string(), z.unknown()).nullable().optional(),
    }).parse(request.body)
    reply.send(await chapterService.update(request.authUser.sub, params.novelId, params.chapterId, body))
  },

  async remove(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), chapterId: z.string().uuid() }).parse(request.params)
    await chapterService.remove(request.authUser.sub, params.novelId, params.chapterId)
    reply.send({ success: true })
  },

  async reorder(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid() }).parse(request.params)
    const body = z.object({ orderedIds: z.array(z.string().uuid()).min(1) }).parse(request.body)
    reply.send(await chapterService.reorder(request.authUser.sub, params.novelId, body.orderedIds))
  },

  async history(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), chapterId: z.string().uuid() }).parse(request.params)
    reply.send(await chapterService.history(request.authUser.sub, params.novelId, params.chapterId))
  },

  async restore(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ novelId: z.string().uuid(), chapterId: z.string().uuid() }).parse(request.params)
    const body = z.object({ snapshotId: z.string().uuid() }).parse(request.body)
    reply.send(await chapterService.restore(request.authUser.sub, params.novelId, params.chapterId, body.snapshotId))
  },
}
