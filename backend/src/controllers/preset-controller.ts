import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { presetService } from '../services/preset-service.js'

export const presetController = {
  async import(request: FastifyRequest, reply: FastifyReply) {
    const body = z.object({
      name: z.string().min(1).max(200),
      description: z.string().optional(),
      rawJson: z.record(z.string(), z.unknown()),
      isDefault: z.boolean().optional(),
    }).parse(request.body)
    reply.send(await presetService.import(request.authUser.sub, body))
  },

  async list(request: FastifyRequest, reply: FastifyReply) {
    reply.send(await presetService.list(request.authUser.sub))
  },

  async get(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    reply.send(await presetService.get(request.authUser.sub, params.id))
  },

  async update(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z.object({
      name: z.string().optional(),
      description: z.string().optional(),
      rawJson: z.record(z.string(), z.unknown()).optional(),
      isDefault: z.boolean().optional(),
    }).parse(request.body)
    reply.send(await presetService.update(request.authUser.sub, params.id, body))
  },

  async remove(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    await presetService.remove(request.authUser.sub, params.id)
    reply.send({ success: true })
  },

  async duplicate(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    reply.send(await presetService.duplicate(request.authUser.sub, params.id))
  },

  async export(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    reply.send(await presetService.export(request.authUser.sub, params.id))
  },

  async getSettings(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    reply.send(await presetService.getSettings(request.authUser.sub, params.id))
  },

  async saveSettings(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z.object({
      promptOverrides: z.record(z.string(), z.object({ enabled: z.boolean() })).optional(),
      modelParams: z.record(z.string(), z.unknown()).optional(),
      lingjingSources: z.record(z.string(), z.object({ enabled: z.boolean() })).optional(),
    }).parse(request.body)
    reply.send(await presetService.saveSettings(request.authUser.sub, params.id, body))
  },
}
