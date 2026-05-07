import { appConfig } from '../config/env.js'
import { getDb } from '../database/knex.js'
import { findUserById } from '../models/auth-model.js'
import {
  findPlatformApiKeyById,
  listPlatformApiKeys,
  updatePlatformApiKey,
} from '../models/admin-model.js'
import { decryptSecret, encryptSecret } from '../utils/crypto.js'
import { AppError } from '../utils/errors.js'

export interface ResolvedApiCredential {
  apiKey: string
  apiBase: string
  model: string
  source: 'platform' | 'user_own' | 'mock'
  platformKeyId: string | null
}

function pickWeightedKey<T extends { weight: number }>(items: T[]) {
  if (items.length === 0) {
    return null
  }

  const total = items.reduce((sum, item) => sum + Math.max(item.weight, 1), 0)
  let threshold = Math.random() * total
  for (const item of items) {
    threshold -= Math.max(item.weight, 1)
    if (threshold <= 0) {
      return item
    }
  }

  return items[0]
}

export const platformKeyService = {
  async resolveCredential(userId: string): Promise<ResolvedApiCredential> {
    const user = await findUserById(userId)
    if (user?.own_api_key_encrypted && user.own_api_base) {
      return {
        apiKey: decryptSecret(user.own_api_key_encrypted),
        apiBase: user.own_api_base,
        model: user.own_api_model || appConfig.llmModel || appConfig.defaultModel,
        source: 'user_own',
        platformKeyId: null,
      }
    }

    const platformKeys = await listPlatformApiKeys()
    const activeKeys = platformKeys.filter((item) => item.status === 'active')
    const retryableKeys = platformKeys.filter((item) => item.status === 'error')
    const selected = pickWeightedKey(activeKeys.length > 0 ? activeKeys : retryableKeys)
    if (selected) {
      return {
        apiKey: decryptSecret(selected.api_key_encrypted),
        apiBase: selected.api_base,
        model: selected.model_name,
        source: 'platform',
        platformKeyId: selected.id,
      }
    }

    if (appConfig.llmApiKey) {
      return {
        apiKey: appConfig.llmApiKey,
        apiBase: appConfig.llmBaseUrl,
        model: appConfig.llmModel,
        source: 'platform',
        platformKeyId: null,
      }
    }

    if (appConfig.allowMockAi) {
      return {
        apiKey: '',
        apiBase: appConfig.llmBaseUrl,
        model: appConfig.llmModel,
        source: 'mock',
        platformKeyId: null,
      }
    }

    throw new AppError('当前没有可用的 AI 模型，请先在个人设置或管理后台配置可用的 API Key。', 503, 'AI_CREDENTIAL_NOT_CONFIGURED')
  },

  async markUsage(platformKeyId: string | null, totalTokens: number) {
    if (!platformKeyId) {
      return
    }

    // Atomic SQL increment — single DB round-trip, no read-modify-write race
    const [updated] = await getDb()<Record<string, unknown>>('platform_apikeys')
      .where({ id: platformKeyId })
      .update({
        daily_calls: getDb().raw('daily_calls + 1'),
        daily_tokens: getDb().raw('daily_tokens + ?', [totalTokens]),
        total_tokens: getDb().raw('total_tokens + ?', [totalTokens]),
        last_error: null,
        status: 'active',
        updated_at: getDb().fn.now(),
      })
      .returning('*')

    if (!updated) {
      return
    }
  },

  async markError(platformKeyId: string | null, message: string) {
    if (!platformKeyId) {
      return
    }

    const key = await findPlatformApiKeyById(platformKeyId)
    if (!key) {
      return
    }

    await updatePlatformApiKey(platformKeyId, {
      status: 'error',
      last_error: message,
    })
  },

  async buildResolvedCredential(input: {
    id?: string
    apiKey?: string
    apiBase?: string
    modelName?: string
  }) {
    if (input.id) {
      const row = await findPlatformApiKeyById(input.id)
      if (!row) {
        throw new AppError('平台 Key 不存在', 404, 'API_KEY_NOT_FOUND')
      }

      return {
        apiKey: decryptSecret(row.api_key_encrypted),
        apiBase: row.api_base,
        model: row.model_name,
        source: 'platform' as const,
        platformKeyId: row.id,
      }
    }

    if (!input.apiKey || !input.apiBase || !input.modelName) {
      throw new AppError('请提供完整的 Key 测试信息', 400, 'API_KEY_TEST_INPUT_INVALID')
    }

    return {
      apiKey: input.apiKey,
      apiBase: input.apiBase,
      model: input.modelName,
      source: 'platform' as const,
      platformKeyId: null,
    }
  },

  async testConnection(input: {
    id?: string
    apiKey?: string
    apiBase?: string
    modelName?: string
  }) {
    const credential = await this.buildResolvedCredential(input)
    const abortController = new AbortController()
    const timeout = setTimeout(() => abortController.abort(), 8_000)

    try {
      const response = await fetch(`${credential.apiBase}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${credential.apiKey}`,
        },
        body: JSON.stringify({
          model: credential.model,
          messages: [{ role: 'user', content: 'ping' }],
          temperature: 0,
          max_tokens: 1,
          stream: false,
        }),
        signal: abortController.signal,
      })

      if (!response.ok) {
        const message = `连通性测试失败: ${response.status}`
        if (credential.platformKeyId) {
          await this.markError(credential.platformKeyId, message)
        }
        throw new AppError(message, 502, 'API_KEY_TEST_FAILED')
      }

      if (credential.platformKeyId) {
        await updatePlatformApiKey(credential.platformKeyId, {
          status: 'active',
          last_error: null,
        })
      }

      return {
        ok: true,
        apiBase: credential.apiBase,
        model: credential.model,
        message: 'Key 连通性测试成功',
      }
    } catch (error) {
      if (error instanceof AppError) {
        throw error
      }
      const message = error instanceof Error ? error.message : 'Key 连通性测试失败'
      if (credential.platformKeyId) {
        await this.markError(credential.platformKeyId, message)
      }
      throw new AppError(message, 502, 'API_KEY_TEST_FAILED')
    } finally {
      clearTimeout(timeout)
    }
  },

  encryptForStorage(apiKey: string) {
    return encryptSecret(apiKey)
  },
}
