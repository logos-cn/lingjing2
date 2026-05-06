import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { listOwnModelsMock } = vi.hoisted(() => ({
  listOwnModelsMock: vi.fn(),
}))

vi.mock('../middlewares/auth.js', () => ({
  requireAuth: async (request: { authUser?: unknown }) => {
    request.authUser = {
      sub: 'user-1',
      username: 'tester',
      role: 'user',
    }
  },
}))

vi.mock('../services/auth-service.js', () => ({
  authService: {
    register: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
  },
}))

vi.mock('../services/profile-service.js', () => ({
  profileService: {
    get: vi.fn(),
    update: vi.fn(),
    listOwnModels: listOwnModelsMock,
  },
}))

import { registerAuthRoutes } from '../routes/auth.js'

describe('auth routes integration', () => {
  let app: ReturnType<typeof Fastify>

  beforeEach(async () => {
    listOwnModelsMock.mockReset()
    app = Fastify()
    await registerAuthRoutes(app)
    await app.ready()
  })

  afterEach(async () => {
    await app.close()
  })

  it('passes own API config through the auth model discovery route', async () => {
    listOwnModelsMock.mockResolvedValue([
      { provider: 'deepseek', model: 'deepseek-chat', label: 'deepseek-chat' },
    ])

    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/models',
      payload: {
        ownApiBase: 'https://api.deepseek.com/v1',
        ownApiKey: 'sk-test',
      },
    })

    expect(response.statusCode).toBe(200)
    expect(listOwnModelsMock).toHaveBeenCalledWith('user-1', {
      ownApiBase: 'https://api.deepseek.com/v1',
      ownApiKey: 'sk-test',
    })
    expect(response.json()).toEqual({
      models: [{ provider: 'deepseek', model: 'deepseek-chat', label: 'deepseek-chat' }],
    })
  })
})
