import { getRedis } from './redis-service.js'

const SESSION_PREFIX = 'refresh-session:'

export async function cacheRefreshSession(sessionId: string, userId: string, ttlSeconds: number) {
  const redis = await getRedis()
  if (!redis) {
    return
  }

  await redis.set(`${SESSION_PREFIX}${sessionId}`, userId, 'EX', ttlSeconds)
}

export async function hasCachedRefreshSession(sessionId: string) {
  const redis = await getRedis()
  if (!redis) {
    return true
  }

  const value = await redis.get(`${SESSION_PREFIX}${sessionId}`)
  return Boolean(value)
}

export async function deleteCachedRefreshSession(sessionId: string) {
  const redis = await getRedis()
  if (!redis) {
    return
  }

  await redis.del(`${SESSION_PREFIX}${sessionId}`)
}
