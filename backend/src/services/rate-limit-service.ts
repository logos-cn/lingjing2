import { systemConfigService } from './system-config-service.js'

const WINDOW_MS = 60_000

const counters = new Map<string, { count: number; resetAt: number }>()

function pruneExpired(now: number) {
  for (const [key, value] of counters.entries()) {
    if (value.resetAt <= now) {
      counters.delete(key)
    }
  }
}

export const rateLimitService = {
  async check(key: string) {
    const limit = await systemConfigService.getDefaultRateLimit()
    if (limit <= 0) {
      return {
        allowed: true,
        limit,
        remaining: Number.POSITIVE_INFINITY,
        resetAt: new Date(Date.now() + WINDOW_MS),
      }
    }

    const now = Date.now()
    pruneExpired(now)

    const current = counters.get(key)
    if (!current || current.resetAt <= now) {
      const next = {
        count: 1,
        resetAt: now + WINDOW_MS,
      }
      counters.set(key, next)
      return {
        allowed: true,
        limit,
        remaining: Math.max(0, limit - next.count),
        resetAt: new Date(next.resetAt),
      }
    }

    if (current.count >= limit) {
      return {
        allowed: false,
        limit,
        remaining: 0,
        resetAt: new Date(current.resetAt),
      }
    }

    current.count += 1
    counters.set(key, current)
    return {
      allowed: true,
      limit,
      remaining: Math.max(0, limit - current.count),
      resetAt: new Date(current.resetAt),
    }
  },

  reset() {
    counters.clear()
  },
}
