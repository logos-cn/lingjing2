import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import Fastify from 'fastify'
import { ZodError } from 'zod'

import { appConfig } from './config/env.js'
import { closeDb, runMigrations, runSeeds } from './database/knex.js'
import { decodeAccessToken, extractToken } from './middlewares/auth.js'
import { registerRoutes } from './routes/index.js'
import { startHousekeepingTasks } from './services/housekeeping-service.js'
import { closeQueues } from './services/queue-service.js'
import { rateLimitService } from './services/rate-limit-service.js'
import { closeRedis } from './services/redis-service.js'
import { AppError } from './utils/errors.js'

const AUTH_RATE_LIMIT = 5
const AUTH_WINDOW_MS = 60_000

/** Hard-coded 5 req/min rate limit for auth login/register, backed by Redis. */
async function checkAuthRate(ip: string) {
  const result = await rateLimitService.check(`auth:${ip}`)
  // Override: auth always enforced at 5/min regardless of global config
  if (result.remaining === Number.POSITIVE_INFINITY || result.limit > AUTH_RATE_LIMIT) {
    const count = result.limit - result.remaining
    const remaining = Math.max(0, AUTH_RATE_LIMIT - count)
    return {
      allowed: remaining > 0,
      limit: AUTH_RATE_LIMIT,
      remaining,
      resetAt: result.resetAt,
    }
  }
  return result
}

export async function createApp() {
  const app = Fastify({
    logger: true,
  })

  await app.register(cors, {
    origin: appConfig.frontendOrigin,
    credentials: true,
  })
  await app.register(cookie)

  if (appConfig.autoMigrate) {
    await runMigrations()
    await runSeeds()
  }

  app.addHook('onRequest', async (request, reply) => {
    // Skip rate limiting for health checks and static assets
    if (
      !request.url.startsWith('/api/') ||
      request.url === '/health'
    ) {
      return
    }

    const token = extractToken(request)
    let identity = request.ip

    if (token) {
      try {
        identity = decodeAccessToken(token).sub
      } catch {
        identity = request.ip
      }
    }

    // Stricter limit for auth login/register (5 req/min per IP)
    const isAuthStrict = request.url === '/api/auth/login' || request.url === '/api/auth/register'
    const rate = isAuthStrict
      ? await checkAuthRate(request.ip)
      : await rateLimitService.check(`${request.method}:${identity}`)

    reply.header('X-RateLimit-Limit', String(rate.limit))
    reply.header('X-RateLimit-Remaining', Number.isFinite(rate.remaining) ? String(rate.remaining) : 'unlimited')
    reply.header('X-RateLimit-Reset', rate.resetAt.toISOString())

    if (!rate.allowed) {
      throw new AppError('请求过于频繁，请稍后再试', 429, 'RATE_LIMIT_EXCEEDED')
    }
  })

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      reply.code(error.statusCode).send({
        code: error.code,
        message: error.message,
      })
      return
    }

    if (error instanceof ZodError) {
      reply.code(400).send({
        code: 'VALIDATION_ERROR',
        message: error.issues[0]?.message ?? '请求参数不合法',
        issues: appConfig.isProduction ? undefined : error.issues,
      })
      return
    }

    app.log.error(error)
    reply.code(500).send({
      code: 'INTERNAL_SERVER_ERROR',
      message: appConfig.isProduction ? '服务器内部错误' : (error instanceof Error ? error.message : '服务器内部错误'),
    })
  })

  const stopHousekeeping = startHousekeepingTasks(app.log)

  app.addHook('onClose', async () => {
    stopHousekeeping()
    await closeQueues()
    await closeRedis()
    await closeDb()
  })

  await registerRoutes(app)

  return app
}
