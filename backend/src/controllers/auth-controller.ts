import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { appConfig } from '../config/env.js'
import { authService } from '../services/auth-service.js'
import { profileService } from '../services/profile-service.js'

const authSchema = z.object({
  username: z.string().min(3).max(50),
  password: z.string().min(8).max(100),
})

function setAuthCookies(reply: FastifyReply, payload: { accessToken: string; refreshToken: string }) {
  const cookieOptions = {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: appConfig.cookieSecure,
  }

  reply.setCookie(appConfig.accessTokenCookie, payload.accessToken, cookieOptions)
  reply.setCookie(appConfig.refreshTokenCookie, payload.refreshToken, {
    ...cookieOptions,
    maxAge: 60 * 60 * 24 * 7,
  })
}

function clearAuthCookies(reply: FastifyReply) {
  const cookieOptions = {
    path: '/',
    secure: appConfig.cookieSecure,
    sameSite: 'lax' as const,
  }

  reply.clearCookie(appConfig.accessTokenCookie, cookieOptions)
  reply.clearCookie(appConfig.refreshTokenCookie, cookieOptions)
}

export const authController = {
  async register(request: FastifyRequest, reply: FastifyReply) {
    const body = authSchema.extend({
      inviteCode: z.string().trim().optional(),
    }).parse(request.body)
    const result = await authService.register(body)
    setAuthCookies(reply, result)
    reply.send({ user: result.user })
  },

  async login(request: FastifyRequest, reply: FastifyReply) {
    const body = authSchema.parse(request.body)
    const result = await authService.login(body)
    setAuthCookies(reply, result)
    reply.send({ user: result.user })
  },

  async refresh(request: FastifyRequest, reply: FastifyReply) {
    const refreshToken =
      request.cookies[appConfig.refreshTokenCookie] ||
      z.object({ refreshToken: z.string() }).parse(request.body).refreshToken
    const result = await authService.refresh(refreshToken)
    setAuthCookies(reply, result)
    reply.send({ user: result.user })
  },

  async logout(request: FastifyRequest, reply: FastifyReply) {
    await authService.logout(request.cookies[appConfig.refreshTokenCookie] ?? null)
    clearAuthCookies(reply)
    reply.send({ success: true })
  },

  async session(request: FastifyRequest, reply: FastifyReply) {
    reply.send(await profileService.get(request.authUser.sub))
  },

  async updateSettings(request: FastifyRequest, reply: FastifyReply) {
    const body = z
      .object({
        ownApiKey: z.string().trim().optional().nullable(),
        ownApiBase: z.string().trim().optional().nullable(),
        ownApiModel: z.string().trim().optional().nullable(),
        dailyTokenLimit: z.number().int().nonnegative().optional(),
      })
      .parse(request.body)

    const user = await profileService.update(request.authUser.sub, body)
    reply.send({ user })
  },

  async updateProfile(request: FastifyRequest, reply: FastifyReply) {
    const body = z
      .object({
        nickname: z.string().trim().max(30).optional().nullable(),
        avatarUrl: z.string().trim().max(1024).optional().nullable(),
      })
      .parse(request.body)

    const user = await profileService.updateProfile(request.authUser.sub, body)
    reply.send({ user })
  },

  async uploadAvatar(request: FastifyRequest, reply: FastifyReply) {
    const body = z
      .object({
        image: z.string().min(1),
      })
      .parse(request.body)

    if (!body.image.startsWith('data:image/')) {
      reply.status(400).send({ code: 'INVALID_IMAGE', message: '请提供有效的图片数据' })
      return
    }

    const url = await profileService.uploadAvatar(request.authUser.sub, body.image)
    reply.send({ url })
  },

  async getStats(request: FastifyRequest, reply: FastifyReply) {
    const stats = await profileService.getStats(request.authUser.sub)
    reply.send(stats)
  },

  async listOwnModels(request: FastifyRequest, reply: FastifyReply) {
    const body = z
      .object({
        ownApiBase: z.string().trim().optional().nullable(),
        ownApiKey: z.string().trim().optional(),
      })
      .parse(request.body)

    const models = await profileService.listOwnModels(request.authUser.sub, body)
    reply.send({ models })
  },
}
