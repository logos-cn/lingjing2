import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { decryptSecretMock, findUserByIdMock, updateUserMock } = vi.hoisted(() => ({
  decryptSecretMock: vi.fn(),
  findUserByIdMock: vi.fn(),
  updateUserMock: vi.fn(),
}))

vi.mock('../models/auth-model.js', () => ({
  findUserById: findUserByIdMock,
  updateUser: updateUserMock,
}))

vi.mock('../utils/crypto.js', () => ({
  decryptSecret: decryptSecretMock,
}))

import { profileService } from '../services/profile-service.js'

describe('profileService.listOwnModels', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    findUserByIdMock.mockReset()
    updateUserMock.mockReset()
    decryptSecretMock.mockReset()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads models from the user own API /models endpoint', async () => {
    findUserByIdMock.mockResolvedValue({
      id: 'user-1',
      own_api_base: 'https://api.example.com/v1',
      own_api_key_encrypted: 'encrypted-key',
    })
    decryptSecretMock.mockReturnValue('sk-user-own')
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: [
          { id: 'gpt-4.1-mini', owned_by: 'openai' },
          { id: 'deepseek-chat', owned_by: 'deepseek' },
        ],
      }),
    })

    const models = await profileService.listOwnModels('user-1', {})

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/v1/models',
      expect.objectContaining({
        method: 'GET',
        headers: {
          Authorization: 'Bearer sk-user-own',
        },
      }),
    )
    expect(models).toEqual([
      { provider: 'deepseek', model: 'deepseek-chat', label: 'deepseek-chat' },
      { provider: 'openai', model: 'gpt-4.1-mini', label: 'gpt-4.1-mini' },
    ])
  })

  it('rejects requests without an available API key', async () => {
    findUserByIdMock.mockResolvedValue({
      id: 'user-1',
      own_api_base: 'https://api.example.com/v1',
      own_api_key_encrypted: null,
    })

    await expect(profileService.listOwnModels('user-1', {})).rejects.toMatchObject({
      code: 'OWN_API_KEY_REQUIRED',
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
