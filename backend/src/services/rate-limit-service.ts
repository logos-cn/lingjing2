import { systemConfigService } from './system-config-service.js'

const WINDOW_MS = 60_000
const MAX_COUNTER_ENTRIES = 10_000

const counters = new Map<string, { count: number; resetAt: number }>()

function pruneExpired(now: number) {
  for (const [key, value] of counters.entries()) {
    if (value.resetAt <= now) {
      counters.delete(key)
    }
  }
}

/** Evict oldest entries when the map exceeds the cap to prevent unbounded memory growth. */
function evictIfNeeded(targetCount: number) {
  if (counters.size <= MAX_COUNTER_ENTRIES) return

  const entries = Array.from(counters.entries()).sort(
    (a, b) => a[1].resetAt - b[1].resetAt,
  )
  for (const [key] of entries.slice(0, entries.length - targetCount)) {
    counters.delete(key)
  }
}

/** Add small random jitter to window resets so clients don't synchronize. */
function jitteredResetAt(now: number): number {
  const jitter = Math.floor(Math.random() * WINDOW_MS * 0.1)
  return now + WINDOW_MS + jitter
}

export const rateLimitService = {
  async check(key: string) {
    const limit = await systemConfigService.getDefaultRateLimit()
    if (limit <= 0) {
      return {
        allowed: true,
        limit,
        remaining: Number.POSITIVE_INFINITY,
        resetAt: new Date(jitteredResetAt(Date.now())),
      }
    }

    const now = Date.now()
    pruneExpired(now)

    const current = counters.get(key)
    if (!current || current.resetAt <= now) {
      const next = {
        count: 1,
        resetAt: jitteredResetAt(now),
      }
      counters.set(key, next)
      evictIfNeeded(Math.floor(MAX_COUNTER_ENTRIES * 0.8))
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
