import { decryptSecret } from '../utils/crypto.js'
import { AppError } from '../utils/errors.js'
import { updateUser } from '../models/auth-model.js'
import type { ModelOptionDto } from '../types/domain.js'
import { toSafeUser } from '../models/mappers.js'
import { platformKeyService } from './platform-key-service.js'
import { systemConfigService } from './system-config-service.js'
import { usageService } from './usage-service.js'

function normalizeApiBase(value: string) {
  return value.trim().replace(/\/+$/, '')
}

function normalizeModelOptions(payload: unknown): ModelOptionDto[] {
  const rows =
    Array.isArray(payload)
      ? payload
      : Array.isArray((payload as { data?: unknown[] } | null | undefined)?.data)
        ? (payload as { data: unknown[] }).data
        : Array.isArray((payload as { models?: unknown[] } | null | undefined)?.models)
          ? (payload as { models: unknown[] }).models
          : null

  if (!rows) {
    throw new AppError('模型列表格式无法识别', 502, 'MODEL_LIST_INVALID_RESPONSE')
  }

  const models = rows
    .map((row) => {
      if (typeof row === 'string') {
        const model = row.trim()
        return model ? { provider: 'user_own', model, label: model } : null
      }

      if (!row || typeof row !== 'object') {
        return null
      }

      const record = row as Record<string, unknown>
      const model = typeof record.id === 'string'
        ? record.id.trim()
        : typeof record.model === 'string'
          ? record.model.trim()
          : ''

      if (!model) {
        return null
      }

      const provider = typeof record.owned_by === 'string' && record.owned_by.trim() ? record.owned_by.trim() : 'user_own'
      const label = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : model
      return {
        provider,
        model,
        label,
      }
    })
    .filter((item): item is ModelOptionDto => Boolean(item))
    .sort((left, right) => left.label.localeCompare(right.label, 'zh-CN'))

  if (models.length === 0) {
    throw new AppError('上游接口返回了空模型列表', 502, 'MODEL_LIST_EMPTY')
  }

  return models
}

export const profileService = {
  async get(userId: string) {
    const { findUserById } = await import('../models/auth-model.js')
    const user = await findUserById(userId)
    if (!user) {
      throw new Error('用户不存在')
    }

    const withUsage = await usageService.applyCurrentDailyUsage(user)

    return {
      user: toSafeUser(withUsage),
      availableModels: await systemConfigService.availableModels(),
      defaultModel: await systemConfigService.getValue('default_model', 'deepseek-chat'),
      announcement: await systemConfigService.getValue('system_announcement', ''),
    }
  },

  async update(userId: string, input: {
    ownApiKey?: string | null
    ownApiBase?: string | null
    ownApiModel?: string | null
    dailyTokenLimit?: number
  }) {
    const { findUserById } = await import('../models/auth-model.js')
    const user = await findUserById(userId)
    if (!user) {
      throw new Error('用户不存在')
    }

    const updated = await updateUser(userId, {
      own_api_key_encrypted:
        input.ownApiKey === undefined
          ? user.own_api_key_encrypted
          : input.ownApiKey
            ? platformKeyService.encryptForStorage(input.ownApiKey)
            : null,
      own_api_base: input.ownApiBase ?? user.own_api_base,
      own_api_model: input.ownApiModel ?? user.own_api_model,
      daily_token_limit: input.dailyTokenLimit ?? user.daily_token_limit,
    })

    if (!updated) {
      throw new Error('更新个人设置失败')
    }

    return toSafeUser(await usageService.applyCurrentDailyUsage(updated))
  },

  async updateProfile(userId: string, input: {
    nickname?: string | null
    avatarUrl?: string | null
  }) {
    const { findUserById } = await import('../models/auth-model.js')
    const user = await findUserById(userId)
    if (!user) {
      throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
    }

    const patch: Record<string, unknown> = {}
    if (input.nickname !== undefined) {
      patch.nickname = input.nickname || null
    }
    if (input.avatarUrl !== undefined) {
      patch.avatar_url = input.avatarUrl || null
    }

    const updated = await updateUser(userId, patch)
    if (!updated) {
      throw new AppError('更新个人资料失败', 500, 'PROFILE_UPDATE_FAILED')
    }

    return toSafeUser(await usageService.applyCurrentDailyUsage(updated))
  },

  async uploadAvatar(userId: string, imageDataUrl: string) {
    const { findUserById } = await import('../models/auth-model.js')
    const { mkdirSync, writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')

    const user = await findUserById(userId)
    if (!user) {
      throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
    }

    const match = imageDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/)
    if (!match) {
      throw new AppError('不支持的图片格式', 400, 'INVALID_IMAGE_FORMAT')
    }

    const ext = match[1] === 'jpeg' ? 'jpg' : match[1]
    const buffer = Buffer.from(match[2], 'base64')

    if (buffer.length > 2 * 1024 * 1024) {
      throw new AppError('头像图片不能超过 2MB', 400, 'IMAGE_TOO_LARGE')
    }

    const uploadsDir = join(process.cwd(), 'uploads', 'avatars')
    mkdirSync(uploadsDir, { recursive: true })

    const filename = `${userId}.${ext}`
    writeFileSync(join(uploadsDir, filename), buffer)

    const avatarUrl = `/avatars/${filename}`
    await updateUser(userId, { avatar_url: avatarUrl })

    return avatarUrl
  },

  async getStats(userId: string) {
    const { getDb } = await import('../database/knex.js')

    const totalRow = (await getDb()('usage_logs')
      .where({ user_id: userId })
      .sum('total_tokens as total_tokens')
      .sum('output_tokens as output_tokens')
      .first()) as { total_tokens?: string; output_tokens?: string } | undefined

    const cumulativeTokens = Number(totalRow?.total_tokens ?? 0)
    const cumulativeOutputTokens = Number(totalRow?.output_tokens ?? 0)

    // Rough estimate: 1 output token ≈ 0.6 Chinese characters
    const estimatedAiChars = Math.floor(cumulativeOutputTokens * 0.6)

    const requestCount = (await getDb()('usage_logs')
      .where({ user_id: userId })
      .count('* as count')
      .first()) as { count?: string } | undefined

    return {
      cumulativeTokens,
      cumulativeOutputTokens,
      estimatedAiChars,
      totalRequests: Number(requestCount?.count ?? 0),
    }
  },

  async listOwnModels(userId: string, input: {
    ownApiBase?: string | null
    ownApiKey?: string | null
  }) {
    const { findUserById } = await import('../models/auth-model.js')
    const user = await findUserById(userId)
    if (!user) {
      throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
    }

    const apiBase = normalizeApiBase(input.ownApiBase ?? user.own_api_base ?? '')
    const apiKey =
      input.ownApiKey === undefined
        ? (user.own_api_key_encrypted ? decryptSecret(user.own_api_key_encrypted) : '')
        : (input.ownApiKey ?? '').trim()

    if (!apiBase) {
      throw new AppError('请先填写个人 API Base。', 400, 'OWN_API_BASE_REQUIRED')
    }

    if (!apiKey) {
      throw new AppError('请先填写个人 API Key，或先保存已有 Key。', 400, 'OWN_API_KEY_REQUIRED')
    }

    const abortController = new AbortController()
    const timeout = setTimeout(() => abortController.abort(), 8_000)

    try {
      const response = await fetch(`${apiBase}/models`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        signal: abortController.signal,
      })

      if (!response.ok) {
        const errorText = await response.text().catch(() => '')
        const compactError = errorText.replace(/\s+/g, ' ').trim()
        throw new AppError(
          compactError ? `模型列表拉取失败: ${response.status} · ${compactError}` : `模型列表拉取失败: ${response.status}`,
          502,
          'MODEL_LIST_FETCH_FAILED',
        )
      }

      return normalizeModelOptions(await response.json())
    } catch (error) {
      if (error instanceof AppError) {
        throw error
      }

      const message = error instanceof Error ? error.message : '模型列表拉取失败'
      throw new AppError(message, 502, 'MODEL_LIST_FETCH_FAILED')
    } finally {
      clearTimeout(timeout)
    }
  },
}
