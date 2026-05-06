import RedisPackage from 'ioredis'

import { appConfig } from '../config/env.js'

const RedisCtor = ((RedisPackage as unknown as { default?: unknown }).default ??
  RedisPackage) as new (url: string, options: Record<string, unknown>) => {
  connect: () => Promise<void>
  disconnect: () => void
  quit: () => Promise<void>
  duplicate: () => unknown
  on: (event: 'error', listener: (error: Error) => void) => unknown
  set: (key: string, value: string, mode: 'EX', ttlSeconds: number) => Promise<unknown>
  get: (key: string) => Promise<string | null>
  del: (key: string) => Promise<unknown>
}

let redis: InstanceType<typeof RedisCtor> | null = null
let attempted = false

export async function getRedis() {
  if (redis) {
    return redis
  }

  if (attempted) {
    return null
  }

  attempted = true
  const client = new RedisCtor(appConfig.redisUrl, {
    maxRetriesPerRequest: null,
    lazyConnect: true,
  })
  client.on('error', () => {
    // Redis is optional in local/test environments. Connection failures are handled by returning null.
  })

  try {
    await client.connect()
    redis = client
    return redis
  } catch {
    client.disconnect()
    return null
  }
}

export async function closeRedis() {
  if (redis) {
    await redis.quit()
    redis = null
  }
}
