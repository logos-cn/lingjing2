import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { adminService } from '../services/admin-service.js'

export const adminController = {
  async dashboard(_request: FastifyRequest, reply: FastifyReply) {
    reply.send(await adminService.dashboard())
  },

  async users(_request: FastifyRequest, reply: FastifyReply) {
    reply.send(await adminService.listUsers())
  },

  async createUser(request: FastifyRequest, reply: FastifyReply) {
    const body = z.object({
      username: z.string().trim().min(3).max(50),
      password: z.string().min(8).max(100),
      status: z.enum(['active', 'banned']).optional(),
      role: z.enum(['user', 'admin']).optional(),
      dailyTokenLimit: z.number().int().nonnegative().optional(),
    }).parse(request.body)
    reply.code(201).send(await adminService.createUser(body, {
      operatorId: request.authUser.sub,
      ipAddress: request.ip,
    }))
  },

  async updateUser(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ userId: z.string().uuid() }).parse(request.params)
    const body = z.object({
      status: z.enum(['active', 'banned']).optional(),
      role: z.enum(['user', 'admin']).optional(),
      dailyTokenLimit: z.number().int().nonnegative().optional(),
      resetPassword: z.string().min(6).optional(),
    }).parse(request.body)
    reply.send(await adminService.updateUser(params.userId, body, {
      operatorId: request.authUser.sub,
      ipAddress: request.ip,
    }))
  },

  async deleteUser(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ userId: z.string().uuid() }).parse(request.params)
    await adminService.deleteUser(params.userId, {
      operatorId: request.authUser.sub,
      ipAddress: request.ip,
    })
    reply.send({ success: true })
  },

  async apiKeys(_request: FastifyRequest, reply: FastifyReply) {
    reply.send(await adminService.listApiKeys())
  },

  async createApiKey(request: FastifyRequest, reply: FastifyReply) {
    const body = z.object({
      name: z.string().min(1),
      apiKey: z.string().min(1),
      apiBase: z.string().min(1),
      modelName: z.string().min(1),
      weight: z.number().int().positive().optional(),
      status: z.enum(['active', 'disabled', 'error']).optional(),
    }).parse(request.body)
    reply.send(await adminService.createApiKey(body, {
      operatorId: request.authUser.sub,
      ipAddress: request.ip,
    }))
  },

  async testApiKey(request: FastifyRequest, reply: FastifyReply) {
    const body = z.object({
      id: z.string().uuid().optional(),
      apiKey: z.string().optional(),
      apiBase: z.string().optional(),
      modelName: z.string().optional(),
    }).parse(request.body)
    reply.send(await adminService.testApiKey(body, {
      operatorId: request.authUser.sub,
      ipAddress: request.ip,
    }))
  },

  async updateApiKey(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    const body = z.object({
      name: z.string().optional(),
      apiKey: z.string().optional(),
      apiBase: z.string().optional(),
      modelName: z.string().optional(),
      weight: z.number().int().positive().optional(),
      status: z.enum(['active', 'disabled', 'error']).optional(),
    }).parse(request.body)
    reply.send(await adminService.updateApiKey(params.id, body, {
      operatorId: request.authUser.sub,
      ipAddress: request.ip,
    }))
  },

  async deleteApiKey(request: FastifyRequest, reply: FastifyReply) {
    const params = z.object({ id: z.string().uuid() }).parse(request.params)
    await adminService.deleteApiKey(params.id, {
      operatorId: request.authUser.sub,
      ipAddress: request.ip,
    })
    reply.send({ success: true })
  },

  async usage(_request: FastifyRequest, reply: FastifyReply) {
    reply.send(await adminService.usage())
  },

  async audit(_request: FastifyRequest, reply: FastifyReply) {
    reply.send(await adminService.audit())
  },

  async config(_request: FastifyRequest, reply: FastifyReply) {
    reply.send(await adminService.listConfig())
  },

  async usageReport(request: FastifyRequest, reply: FastifyReply) {
    const query = z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
      granularity: z.enum(['hour', 'day', 'week', 'month']).default('day'),
    }).parse(request.query)
    reply.send(await adminService.getUsageReport(query))
  },

  async usageReportExport(request: FastifyRequest, reply: FastifyReply) {
    const query = z.object({
      startDate: z.string().optional(),
      endDate: z.string().optional(),
    }).parse(request.query)
    const csv = await adminService.exportUsageReportCsv({
      ...query,
      granularity: 'day',
    })
    reply.header('Content-Type', 'text/csv; charset=utf-8')
    reply.header('Content-Disposition', `attachment; filename="usage-report-${new Date().toISOString().slice(0, 10)}.csv"`)
    reply.send(csv)
  },

  async reportSummary(_request: FastifyRequest, reply: FastifyReply) {
    reply.send(await adminService.getSummary())
  },

  async updateConfig(request: FastifyRequest, reply: FastifyReply) {
    const body = z.object({
      key: z.string().min(1),
      value: z.unknown(),
      description: z.string().optional(),
    }).parse(request.body)
    reply.send(await adminService.updateConfig(body, {
      operatorId: request.authUser.sub,
      ipAddress: request.ip,
    }))
  },
}
