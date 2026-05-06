import { randomUUID } from 'node:crypto'

import jwt from 'jsonwebtoken'

import { appConfig } from '../config/env.js'
import {
  createRefreshSession,
  createUser,
  deleteExpiredRefreshSessions,
  deleteRefreshSession,
  findRefreshSessionById,
  findUserById,
  findUserByUsername,
} from '../models/auth-model.js'
import { toSafeUser } from '../models/mappers.js'
import type { AuthTokenPayload, RefreshTokenPayload } from '../types/domain.js'
import { hashToken } from '../utils/crypto.js'
import { AppError } from '../utils/errors.js'
import { hashPassword, verifyPassword } from '../utils/password.js'
import {
  cacheRefreshSession,
  deleteCachedRefreshSession,
  hasCachedRefreshSession,
} from './session-cache-service.js'
import { systemConfigService } from './system-config-service.js'
import { usageService } from './usage-service.js'

function createAccessToken(payload: AuthTokenPayload) {
  return jwt.sign(payload, appConfig.jwtSecret, {
    expiresIn: appConfig.jwtAccessTtl as jwt.SignOptions['expiresIn'],
  })
}

function createRefreshToken(payload: RefreshTokenPayload) {
  return jwt.sign(payload, appConfig.jwtRefreshSecret, {
    expiresIn: appConfig.jwtRefreshTtl as jwt.SignOptions['expiresIn'],
  })
}

function decodeRefreshToken(token: string) {
  const payload = jwt.verify(token, appConfig.jwtRefreshSecret) as RefreshTokenPayload & { exp: number }
  if (payload.type !== 'refresh') {
    throw new AppError('刷新令牌无效', 401, 'INVALID_REFRESH_TOKEN')
  }
  return payload
}

async function issueAuthTokens(userId: string) {
  const user = await findUserById(userId)
  if (!user) {
    throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
  }

  const payload: AuthTokenPayload = {
    sub: user.id,
    username: user.username,
    role: user.role,
  }

  const accessToken = createAccessToken(payload)
  const sessionId = randomUUID()
  const refreshPayload: RefreshTokenPayload = {
    ...payload,
    sid: sessionId,
    type: 'refresh',
  }
  const refreshToken = createRefreshToken(refreshPayload)
  const decoded = decodeRefreshToken(refreshToken)
  const expiresAt = new Date(decoded.exp * 1000)

  await createRefreshSession({
    id: sessionId,
    user_id: user.id,
    refresh_token_hash: hashToken(refreshToken),
    expires_at: expiresAt,
  })
  await cacheRefreshSession(sessionId, user.id, Math.max(1, decoded.exp - Math.floor(Date.now() / 1000)))
  const userWithUsage = await usageService.applyCurrentDailyUsage(user)

  return {
    accessToken,
    refreshToken,
    user: toSafeUser(userWithUsage),
  }
}

async function assertMaintenanceAccessForUser(userId: string) {
  const user = await findUserById(userId)
  if (!user) {
    throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
  }

  if (user.role !== 'admin' && (await systemConfigService.isMaintenanceMode())) {
    throw new AppError('系统维护中，仅管理员可访问', 503, 'MAINTENANCE_MODE')
  }

  return user
}

export const authService = {
  async register(input: { username: string; password: string; inviteCode?: string }) {
    const policy = await systemConfigService.getRegistrationPolicy()
    if (!policy.registrationOpen) {
      throw new AppError('当前系统未开放注册', 403, 'REGISTRATION_CLOSED')
    }

    if (await systemConfigService.isMaintenanceMode()) {
      throw new AppError('系统维护中，暂不开放注册', 503, 'MAINTENANCE_MODE')
    }

    if (policy.registrationMode === 'invite' && policy.inviteCode && input.inviteCode !== policy.inviteCode) {
      throw new AppError('邀请码无效', 403, 'INVALID_INVITE_CODE')
    }

    const existing = await findUserByUsername(input.username)
    if (existing) {
      throw new AppError('用户名已存在', 409, 'USERNAME_TAKEN')
    }

    const passwordHash = await hashPassword(input.password)
    const user = await createUser({
      username: input.username,
      password_hash: passwordHash,
      daily_token_limit: appConfig.defaultDailyTokenLimit,
    })

    return issueAuthTokens(user.id)
  },

  async login(input: { username: string; password: string }) {
    const user = await findUserByUsername(input.username)
    if (!user || !(await verifyPassword(input.password, user.password_hash))) {
      throw new AppError('用户名或密码错误', 401, 'INVALID_CREDENTIALS')
    }

    if (user.status !== 'active') {
      throw new AppError('账号已被禁用', 403, 'ACCOUNT_BANNED')
    }

    if (user.role !== 'admin' && (await systemConfigService.isMaintenanceMode())) {
      throw new AppError('系统维护中，仅管理员可登录', 503, 'MAINTENANCE_MODE')
    }

    return issueAuthTokens(user.id)
  },

  async refresh(refreshToken: string) {
    const payload = decodeRefreshToken(refreshToken)
    await assertMaintenanceAccessForUser(payload.sub)
    const session = await findRefreshSessionById(payload.sid)

    if (!session || session.refresh_token_hash !== hashToken(refreshToken)) {
      throw new AppError('刷新会话已失效', 401, 'SESSION_EXPIRED')
    }

    if (!(await hasCachedRefreshSession(payload.sid))) {
      throw new AppError('刷新会话已过期', 401, 'SESSION_CACHE_MISS')
    }

    if (session.expires_at.getTime() < Date.now()) {
      await deleteRefreshSession(session.id)
      await deleteCachedRefreshSession(session.id)
      throw new AppError('刷新会话已过期', 401, 'SESSION_EXPIRED')
    }

    await deleteRefreshSession(session.id)
    await deleteCachedRefreshSession(session.id)
    return issueAuthTokens(payload.sub)
  },

  async logout(refreshToken: string | null) {
    if (!refreshToken) {
      return
    }

    try {
      const payload = decodeRefreshToken(refreshToken)
      await deleteRefreshSession(payload.sid)
      await deleteCachedRefreshSession(payload.sid)
    } catch {
      return
    }
  },

  async getUserFromAccessToken(accessToken: string) {
    const payload = jwt.verify(accessToken, appConfig.jwtSecret) as AuthTokenPayload
    const user = await assertMaintenanceAccessForUser(payload.sub)
    if (user.status !== 'active') {
      throw new AppError('登录状态无效', 401, 'INVALID_SESSION')
    }

    return toSafeUser(await usageService.applyCurrentDailyUsage(user))
  },

  async cleanupExpiredSessions() {
    return deleteExpiredRefreshSessions(new Date())
  },
}
