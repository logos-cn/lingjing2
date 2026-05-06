import { afterEach, describe, expect, it, vi } from 'vitest'

import { rateLimitService } from '../services/rate-limit-service.js'
import { systemConfigService } from '../services/system-config-service.js'

describe('rateLimitService', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    rateLimitService.reset()
  })

  it('allows requests within the configured window limit', async () => {
    vi.spyOn(systemConfigService, 'getDefaultRateLimit').mockResolvedValue(2)

    const first = await rateLimitService.check('GET:user-1')
    const second = await rateLimitService.check('GET:user-1')

    expect(first.allowed).toBe(true)
    expect(second.allowed).toBe(true)
    expect(second.remaining).toBe(0)
  })

  it('rejects requests after the configured limit is exceeded', async () => {
    vi.spyOn(systemConfigService, 'getDefaultRateLimit').mockResolvedValue(1)

    await rateLimitService.check('POST:user-1')
    const blocked = await rateLimitService.check('POST:user-1')

    expect(blocked.allowed).toBe(false)
    expect(blocked.remaining).toBe(0)
  })
})
