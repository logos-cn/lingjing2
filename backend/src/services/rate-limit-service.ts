import { systemConfigService } from './system-config-service.js'
import { getRedis } from './redis-service.js'

const RATE_KEY_PREFIX = 'rate:'
const WINDOW_MS = 60_000

/**
 * Rate limiter backed by Redis (with in-memory fallback).
 *
 * Redis ensures correct counting across PM2 restarts and multi-process deployments.
 * The in-memory fallback activates when Redis is unavailable (local/dev without Redis).
 */

// ── In-memory fallback (only used when Redis is unreachable) ─────────────────
const MAX_COUNTER_ENTRIES = 10_000
const fallbackCounters = new Map<string, { count: number; resetAt: number }>()

function pruneExpired(now: number) {
  for (const [key, value] of fallbackCounters.entries()) {
    if (value.resetAt <= now) {
      fallbackCounters.delete(key)
    }
  }
}

function evictIfNeeded(targetCount: number) {
  if (fallbackCounters.size <= MAX_COUNTER_ENTRIES) return
  const entries = Array.from(fallbackCounters.entries()).sort(
    (a, b) => a[1].resetAt - b[1].resetAt,
  )
  for (const [key] of entries.slice(0, entries.length - targetCount)) {
    fallbackCounters.delete(key)
  }
}

function jitteredResetAt(now: number): number {
  const jitter = Math.floor(Math.random() * WINDOW_MS * 0.1)
  return now + WINDOW_MS + jitter
}

async function checkFallback(key: string, limit: number) {
  const now = Date.now()
  pruneExpired(now)

  const current = fallbackCounters.get(key)
  if (!current || current.resetAt <= now) {
    const next = { count: 1, resetAt: jitteredResetAt(now) }
    fallbackCounters.set(key, next)
    evictIfNeeded(Math.floor(MAX_COUNTER_ENTRIES * 0.8))
    return { allowed: true, count: next.count, resetAt: next.resetAt }
  }

  if (current.count >= limit) {
    return { allowed: false, count: current.count, resetAt: current.resetAt }
  }

  current.count += 1
  fallbackCounters.set(key, current)
  return { allowed: true, count: current.count, resetAt: current.resetAt }
}

// ── Redis-backed path ────────────────────────────────────────────────────────
async function checkRedis(key: string, limit: number) {
  const redis = await getRedis()
  if (!redis) {
    return checkFallback(key, limit)
  }

  const redisKey = `${RATE_KEY_PREFIX}${key}`
  try {
    // INCR is atomic — no read-modify-write race
    const count = await redis.incr(redisKey)

    // Set TTL on first increment (count === 1 means new key)
    if (count === 1) {
      await redis.pexpire(redisKey, WINDOW_MS)
    }

    // Window end is approximate since we don't read the key's TTL on every call.
    // Use current time + WINDOW_MS as a conservative estimate.
    const resetAt = Date.now() + WINDOW_MS

    if (count > limit) {
      return { allowed: false, count, resetAt }
    }

    return { allowed: true, count, resetAt }
  } catch {
    // Redis error — fall back to in-memory
    return checkFallback(key, limit)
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

    const result = await checkRedis(key, limit)
    return {
      allowed: result.allowed,
      limit,
      remaining: Math.max(0, limit - result.count),
      resetAt: new Date(result.resetAt),
    }
  },

  /** Reset all counters (useful for tests). Clears both Redis and fallback. */
  async reset() {
    fallbackCounters.clear()

    const redis = await getRedis()
    if (!redis) return

    try {
      // SCAN + DEL for the rate: prefix
      let cursor = '0'
      do {
        // ioredis scan returns [cursor, keys[]]
        const [nextCursor, keys] = await (redis as any).scan(
          cursor,
          'MATCH',
          `${RATE_KEY_PREFIX}*`,
          'COUNT',
          100,
        )
        cursor = nextCursor
        if (Array.isArray(keys) && keys.length > 0) {
          await redis.del(...keys)
        }
      } while (cursor !== '0')
    } catch {
      // Best effort
    }
  },
}
