import type { FastifyReply, FastifyRequest } from 'fastify'
import jwt from 'jsonwebtoken'

import { appConfig } from '../config/env.js'
import type { AuthTokenPayload } from '../types/domain.js'
import { AppError } from '../utils/errors.js'
import { systemConfigService } from '../services/system-config-service.js'

export function extractToken(request: FastifyRequest) {
  const authorization = request.headers.authorization
  if (authorization?.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length)
  }

  return request.cookies[appConfig.accessTokenCookie]
}

export function decodeAccessToken(token: string) {
  return jwt.verify(token, appConfig.jwtSecret, { algorithms: ['HS256'] }) as AuthTokenPayload
}

export async function requireAuth(request: FastifyRequest, _reply: FastifyReply) {
  const token = extractToken(request)
  if (!token) {
    throw new AppError('未登录', 401, 'UNAUTHORIZED')
  }

  try {
    const payload = decodeAccessToken(token)
    if (payload.role !== 'admin' && (await systemConfigService.isMaintenanceMode())) {
      throw new AppError('系统维护中，仅管理员可访问', 503, 'MAINTENANCE_MODE')
    }
    request.authUser = payload
  } catch (error) {
    if (error instanceof AppError) {
      throw error
    }
    throw new AppError('登录状态已失效', 401, 'INVALID_TOKEN')
  }
}

export async function requireAdmin(request: FastifyRequest, reply: FastifyReply) {
  await requireAuth(request, reply)
  if (request.authUser.role !== 'admin') {
    throw new AppError('需要管理员权限', 403, 'ADMIN_REQUIRED')
  }
}
