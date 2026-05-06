import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { exportService } from '../services/export-service.js'
import { novelService } from '../services/novel-service.js'
import { styleGuideService } from '../services/style-guide-service.js'

const importRelationshipSchema = z.object({
  target: z.string().trim().min(1),
  relation: z.string().trim().min(1),
  detail: z.string().optional(),
})

export const novelController = {
  async create(request: FastifyRequest, reply: FastifyReply) {
    const body = z
      .object({
        title: z.string().min(1).max(200),
        description: z.string().optional(),
        presetId: z.string().uuid().optional().nullable(),
        wordCountTarget: z.number().int().positive().optional(),
      })
      .parse(request.body)

    reply.send(await novelService.create(request.authUser.sub, body))
  },

  async list(request: FastifyRequest, reply: FastifyReply) {
    reply.send(await novelService.list(request.authUser.sub))
  },

  async get(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    reply.send(await novelService.get(request.authUser.sub, params.id))
  },

  async update(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z
      .object({
        title: z.string().min(1).max(200).optional(),
        description: z.string().optional(),
        styleGuide: z.string().optional(),
        presetId: z.string().uuid().nullable().optional(),
        wordCountTarget: z.number().int().positive().optional(),
        status: z.enum(['drafting', 'completed', 'archived']).optional(),
        characterTemplate: z
          .array(
            z.object({
              key: z.string().trim().min(1).max(100),
              label: z.string().trim().min(1).max(30),
              kind: z.enum(['single_line', 'multi_line']).default('single_line'),
              builtIn: z.boolean().default(false),
            }),
          )
          .optional(),
      })
      .parse(request.body)

    reply.send(await novelService.update(request.authUser.sub, params.id, body))
  },

  async extractStyleGuide(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    reply.send(await styleGuideService.extract(request.authUser.sub, params.id))
  },

  async importProjectData(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z
      .object({
        clearExisting: z.boolean().optional(),
        chapters: z
          .array(
            z.object({
              title: z.string().trim().min(1).max(200),
              content: z.string().optional(),
              plotDirective: z.string().optional(),
              status: z.enum(['outline', 'generating', 'draft', 'polished', 'final']).optional(),
            }),
          )
          .optional(),
        characters: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(100),
              aliases: z.array(z.string()).optional(),
              description: z.string().optional(),
              personality: z.string().optional(),
              relationships: z.array(importRelationshipSchema).optional(),
              arcSummary: z.string().optional(),
              firstAppear: z.string().nullable().optional(),
              lastAppear: z.string().nullable().optional(),
              status: z.enum(['active', 'deceased', 'departed', 'unknown']).optional(),
            }),
          )
          .optional(),
        worldEntries: z
          .array(
            z.object({
              category: z.string().trim().min(1).max(50).optional(),
              name: z.string().trim().min(1).max(100),
              keywords: z.array(z.string()).optional(),
              content: z.string().optional(),
            }),
          )
          .optional(),
        events: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(100),
              keywords: z.array(z.string()).optional(),
              content: z.string().optional(),
            }),
          )
          .optional(),
      })
      .parse(request.body)

    reply.send(await novelService.importProjectData(request.authUser.sub, params.id, body))
  },

  async archive(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    reply.send(await novelService.archive(request.authUser.sub, params.id))
  },

  async remove(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    await novelService.remove(request.authUser.sub, params.id)
    reply.send({ success: true })
  },

  async exportDocx(request: FastifyRequest, reply: FastifyReply) {
    const { id } = request.params as { id: string }
    const buffer = await exportService.exportDocx(request.authUser.sub, id)

    const novelResult = await novelService.get(request.authUser.sub, id)
    const filename = encodeURIComponent(`${novelResult.novel.title || '未命名'}.docx`)

    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${filename}`)
      .send(buffer)
  },
}
