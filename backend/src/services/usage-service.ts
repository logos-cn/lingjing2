import { createHash } from 'node:crypto'

import { getDb } from '../database/knex.js'
import { createUsageLog } from '../models/admin-model.js'
import { findUserById, updateUser } from '../models/auth-model.js'
import { toUsageLogDto } from '../models/mappers.js'
import { sumUsageTokensForUserBetween, sumUsageTokensForUsersBetween } from '../models/usage-model.js'
import type { ApiKeySource, UsageActionType, UserRow } from '../types/domain.js'
import { AppError } from '../utils/errors.js'

function userIdToLockKey(userId: string): number {
  const digest = createHash('sha256').update(userId).digest()
  // Use first 4 bytes as a signed 32-bit integer for pg_advisory_lock
  return digest.readInt32BE(0)
}

function normalizeTokenCount(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
}

export function getCurrentDayWindow(now = new Date()) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)

  const end = new Date(start)
  end.setDate(end.getDate() + 1)

  return { start, end }
}

function getMinimumOutputTokens(actionType: UsageActionType) {
  switch (actionType) {
    case 'chat_assist':
      return 96
    case 'rewrite_selection':
    case 'expand_selection':
    case 'polish_selection':
      return 128
    case 'generate_chapter':
    case 'continue_writing':
    case 'extraction':
    default:
      return 256
  }
}

export function evaluateDailyQuota(input: {
  dailyTokenLimit: number
  usedTokens: number
  estimatedInputTokens: number
  requestedMaxTokens: number
  actionType: UsageActionType
}) {
  const dailyTokenLimit = normalizeTokenCount(input.dailyTokenLimit)
  const usedTokens = normalizeTokenCount(input.usedTokens)
  const estimatedInputTokens = normalizeTokenCount(input.estimatedInputTokens)
  const requestedMaxTokens = Math.max(1, normalizeTokenCount(input.requestedMaxTokens))
  if (dailyTokenLimit <= 0) {
    return {
      allowed: true as const,
      remainingTokens: Number.POSITIVE_INFINITY,
      minOutputTokens: getMinimumOutputTokens(input.actionType),
      allowedOutputTokens: requestedMaxTokens,
    }
  }

  const remainingTokens = Math.max(0, dailyTokenLimit - usedTokens)
  const minOutputTokens = getMinimumOutputTokens(input.actionType)
  const outputBudget = Math.max(0, remainingTokens - estimatedInputTokens)

  if (remainingTokens <= 0) {
    return {
      allowed: false as const,
      reason: 'limit_reached' as const,
      remainingTokens,
      minOutputTokens,
    }
  }

  if (outputBudget < minOutputTokens) {
    return {
      allowed: false as const,
      reason: 'insufficient_remaining' as const,
      remainingTokens,
      minOutputTokens,
    }
  }

  return {
    allowed: true as const,
    remainingTokens,
    minOutputTokens,
    allowedOutputTokens: Math.min(requestedMaxTokens, outputBudget),
  }
}

async function readCurrentDailyTokenUsed(userId: string, now = new Date()) {
  const { start, end } = getCurrentDayWindow(now)
  return sumUsageTokensForUserBetween(userId, start, end)
}

async function readCurrentDailyUsageMap(userIds: string[], now = new Date()) {
  const { start, end } = getCurrentDayWindow(now)
  return sumUsageTokensForUsersBetween(userIds, start, end)
}

async function syncStoredDailyUsage(userId: string, now = new Date()) {
  const user = await findUserById(userId)
  if (!user) {
    throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
  }

  const dailyTokenUsed = await readCurrentDailyTokenUsed(userId, now)
  if (user.daily_token_used === dailyTokenUsed) {
    return {
      ...user,
      daily_token_used: dailyTokenUsed,
    }
  }

  const updated = await updateUser(userId, { daily_token_used: dailyTokenUsed })
  return updated ?? {
    ...user,
    daily_token_used: dailyTokenUsed,
  }
}

export const usageService = {
  async log(input: {
    userId: string
    novelId?: string | null
    chapterId?: string | null
    actionType: UsageActionType
    model: string
    inputTokens: number
    outputTokens: number
    totalTokens: number
    apiKeySource: ApiKeySource
    platformKeyId?: string | null
    durationMs: number
  }) {
    const row = await createUsageLog({
      user_id: input.userId,
      novel_id: input.novelId ?? null,
      chapter_id: input.chapterId ?? null,
      action_type: input.actionType,
      model: input.model,
      input_tokens: input.inputTokens,
      output_tokens: input.outputTokens,
      total_tokens: input.totalTokens,
      api_key_source: input.apiKeySource,
      platform_key_id: input.platformKeyId ?? null,
      duration_ms: input.durationMs,
    })

    const user = await syncStoredDailyUsage(input.userId)

    return {
      usageLog: toUsageLogDto(row),
      user,
    }
  },

  async getCurrentDailyTokenUsed(userId: string, now = new Date()) {
    return readCurrentDailyTokenUsed(userId, now)
  },

  async getCurrentDailyTokenUsageMap(userIds: string[], now = new Date()) {
    return readCurrentDailyUsageMap(userIds, now)
  },

  async applyCurrentDailyUsage(user: UserRow, now = new Date()) {
    return {
      ...user,
      daily_token_used: await readCurrentDailyTokenUsed(user.id, now),
    }
  },

  async applyCurrentDailyUsageToUsers(users: UserRow[], now = new Date()) {
    const usageMap = await readCurrentDailyUsageMap(
      users.map((user) => user.id),
      now,
    )

    return users.map((user) => ({
      ...user,
      daily_token_used: usageMap.get(user.id) ?? 0,
    }))
  },

  async assertWithinDailyLimit(input: {
    userId: string
    actionType: UsageActionType
    estimatedInputTokens: number
    requestedMaxTokens: number
  }) {
    const lockKey = userIdToLockKey(input.userId)
    await getDb().raw('SELECT pg_advisory_lock(?)', [lockKey])

    try {
      const user = await findUserById(input.userId)
      if (!user) {
        throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
      }

      const usedTokens = await readCurrentDailyTokenUsed(user.id)
      const decision = evaluateDailyQuota({
        dailyTokenLimit: user.daily_token_limit,
        usedTokens,
        estimatedInputTokens: input.estimatedInputTokens,
        requestedMaxTokens: input.requestedMaxTokens,
        actionType: input.actionType,
      })

      if (!decision.allowed) {
        const message =
          decision.reason === 'limit_reached'
            ? '今日 Token 额度已用尽，请明天再试或提高个人额度上限。'
            : `今日剩余 Token 不足以完成本次请求，当前剩余 ${decision.remainingTokens} Token。`

        throw new AppError(message, 429, 'DAILY_TOKEN_LIMIT_EXCEEDED')
      }

      return {
        user,
        usedTokens,
        remainingTokens: decision.remainingTokens,
        allowedOutputTokens: decision.allowedOutputTokens,
        _lockKey: lockKey,
      }
    } catch (error) {
      await getDb().raw('SELECT pg_advisory_unlock(?)', [lockKey])
      throw error
    }
  },

  async releaseQuotaLock(lockKey?: number) {
    if (lockKey == null) {
      return
    }
    try {
      await getDb().raw('SELECT pg_advisory_unlock(?)', [lockKey])
    } catch {
      // Lock release failure is non-fatal
    }
  },
}
