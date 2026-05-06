import { getDb } from '../database/knex.js'
import { appConfig } from '../config/env.js'
import {
  createAuditLog,
  createPlatformApiKey,
  deletePlatformApiKey,
  findPlatformApiKeyById,
  listAuditLogs,
  listPlatformApiKeys,
  listSystemConfigs,
  listUsageLogs,
  listUsers,
  updatePlatformApiKey,
  upsertSystemConfig,
} from '../models/admin-model.js'
import { createUser as createAuthUser, findUserById, findUserByUsername, updateUser } from '../models/auth-model.js'
import {
  toAuditLogDto,
  toPlatformApiKeyDto,
  toSystemConfigDto,
  toUsageLogDto,
  toSafeUser,
} from '../models/mappers.js'
import { platformKeyService } from './platform-key-service.js'
import { hashPassword } from '../utils/password.js'
import { AppError } from '../utils/errors.js'
import type { SystemConfigValue } from '../types/domain.js'
import { usageService } from './usage-service.js'
import { toIsoString } from '../utils/time.js'

export type ReportGranularity = 'hour' | 'day' | 'week' | 'month'

export interface UsageReportQuery {
  startDate?: string
  endDate?: string
  granularity: ReportGranularity
}

export interface UsageReportBucket {
  period: string
  tokenUsage: number
  apiCalls: number
  activeUsers: number
}

export interface UsageReportResult {
  granularity: ReportGranularity
  buckets: UsageReportBucket[]
  totals: {
    tokenUsage: number
    apiCalls: number
    activeUsers: number
  }
}

export interface ReportSummary {
  novelCount: number
  chapterCount: number
  userCount: number
  avgWordCount: number
  totalWordCount: number
  avgChaptersPerNovel: number
  novelsByStatus: Record<string, number>
  topNovelsByChapters: Array<{ novelId: string; novelTitle: string; chapterCount: number; wordCount: number }>
  topActiveUsers: Array<{ userId: string; username: string; novelCount: number; chapterCount: number }>
  weeklyTrend: Array<{ date: string; tokens: number; calls: number }>
  growthRate: {
    novelsLastWeek: number
    chaptersLastWeek: number
    usersLastWeek: number
    novelsThisWeek: number
    chaptersThisWeek: number
    usersThisWeek: number
  }
}

interface AuditActor {
  operatorId: string | null
  ipAddress?: string | null
}

export const adminService = {
  async dashboard() {
    const [users, novels, chapters, usage] = await Promise.all([
      getDb()('users').count<{ count: string }>('id as count').first(),
      getDb()('novels').count<{ count: string }>('id as count').first(),
      getDb()('chapters').count<{ count: string }>('id as count').first(),
      getDb()('usage_logs').sum<{ sum: string | null }>('total_tokens as sum').first(),
    ])

    return {
      users: Number(users?.count ?? 0),
      novels: Number(novels?.count ?? 0),
      chapters: Number(chapters?.count ?? 0),
      totalTokens: Number(usage?.sum ?? 0),
    }
  },

  async listUsers() {
    const rows = await usageService.applyCurrentDailyUsageToUsers(await listUsers())
    return rows.map(toSafeUser)
  },

  async createUser(input: {
    username: string
    password: string
    status?: 'active' | 'banned'
    role?: 'user' | 'admin'
    dailyTokenLimit?: number
  }, actor?: AuditActor) {
    const existing = await findUserByUsername(input.username)
    if (existing) {
      throw new AppError('用户名已存在', 409, 'USERNAME_TAKEN')
    }

    const created = await createAuthUser({
      username: input.username,
      password_hash: await hashPassword(input.password),
      status: input.status ?? 'active',
      role: input.role ?? 'user',
      daily_token_limit: input.dailyTokenLimit ?? appConfig.defaultDailyTokenLimit,
    })

    if (actor?.operatorId) {
      await this.logAudit({
        operatorId: actor.operatorId,
        action: 'admin.user.create',
        detail: {
          username: created.username,
          role: created.role,
          status: created.status,
          dailyTokenLimit: created.daily_token_limit,
        },
        targetType: 'user',
        targetId: created.id,
        ipAddress: actor.ipAddress ?? null,
      })
    }

    return toSafeUser(await usageService.applyCurrentDailyUsage(created))
  },

  async updateUser(userId: string, patch: {
    status?: 'active' | 'banned'
    role?: 'user' | 'admin'
    dailyTokenLimit?: number
    resetPassword?: string
  }, actor?: AuditActor) {
    const user = await findUserById(userId)
    if (!user) {
      throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
    }

    const updated = await updateUser(userId, {
      status: patch.status ?? user.status,
      role: patch.role ?? user.role,
      daily_token_limit: patch.dailyTokenLimit ?? user.daily_token_limit,
      ...(patch.resetPassword ? { password_hash: await hashPassword(patch.resetPassword) } : {}),
    })

    if (!updated) {
      throw new AppError('更新用户失败', 500, 'USER_UPDATE_FAILED')
    }

    if (actor?.operatorId) {
      await this.logAudit({
        operatorId: actor.operatorId,
        action: patch.resetPassword ? 'admin.user.reset_password' : 'admin.user.update',
        detail: {
          before: {
            status: user.status,
            role: user.role,
            dailyTokenLimit: user.daily_token_limit,
          },
          after: {
            status: updated.status,
            role: updated.role,
            dailyTokenLimit: updated.daily_token_limit,
          },
          resetPassword: Boolean(patch.resetPassword),
        },
        targetType: 'user',
        targetId: updated.id,
        ipAddress: actor.ipAddress ?? null,
      })
    }

    return toSafeUser(await usageService.applyCurrentDailyUsage(updated))
  },

  async deleteUser(userId: string, actor?: AuditActor) {
    const user = await findUserById(userId)
    if (!user) {
      throw new AppError('用户不存在', 404, 'USER_NOT_FOUND')
    }
    if (actor?.operatorId === userId) {
      throw new AppError('不能删除当前登录管理员', 400, 'CANNOT_DELETE_SELF')
    }
    await getDb()('users').where({ id: userId }).delete()
    if (actor?.operatorId) {
      await this.logAudit({
        operatorId: actor.operatorId,
        action: 'admin.user.delete',
        detail: {
          username: user.username,
          role: user.role,
        },
        targetType: 'user',
        targetId: user.id,
        ipAddress: actor.ipAddress ?? null,
      })
    }
  },

  async listApiKeys() {
    const rows = await listPlatformApiKeys()
    return rows.map(toPlatformApiKeyDto)
  },

  async createApiKey(input: {
    name: string
    apiKey: string
    apiBase: string
    modelName: string
    weight?: number
    status?: 'active' | 'disabled' | 'error'
  }, actor?: AuditActor) {
    const row = await createPlatformApiKey({
      name: input.name,
      api_key_encrypted: platformKeyService.encryptForStorage(input.apiKey),
      api_base: input.apiBase,
      model_name: input.modelName,
      weight: input.weight ?? 1,
      status: input.status ?? 'active',
      last_error: null,
    })
    if (actor?.operatorId) {
      await this.logAudit({
        operatorId: actor.operatorId,
        action: 'admin.apikey.create',
        detail: {
          name: row.name,
          apiBase: row.api_base,
          modelName: row.model_name,
          status: row.status,
          weight: row.weight,
        },
        targetType: 'platform_apikey',
        targetId: row.id,
        ipAddress: actor.ipAddress ?? null,
      })
    }
    return toPlatformApiKeyDto(row)
  },

  async updateApiKey(id: string, patch: {
    name?: string
    apiKey?: string
    apiBase?: string
    modelName?: string
    weight?: number
    status?: 'active' | 'disabled' | 'error'
  }, actor?: AuditActor) {
    const row = await findPlatformApiKeyById(id)
    if (!row) {
      throw new AppError('平台 Key 不存在', 404, 'API_KEY_NOT_FOUND')
    }

    const updated = await updatePlatformApiKey(id, {
      name: patch.name ?? row.name,
      api_key_encrypted: patch.apiKey ? platformKeyService.encryptForStorage(patch.apiKey) : row.api_key_encrypted,
      api_base: patch.apiBase ?? row.api_base,
      model_name: patch.modelName ?? row.model_name,
      weight: patch.weight ?? row.weight,
      status: patch.status ?? row.status,
    })

    if (!updated) {
      throw new AppError('更新平台 Key 失败', 500, 'API_KEY_UPDATE_FAILED')
    }

    if (actor?.operatorId) {
      await this.logAudit({
        operatorId: actor.operatorId,
        action: 'admin.apikey.update',
        detail: {
          before: {
            name: row.name,
            apiBase: row.api_base,
            modelName: row.model_name,
            status: row.status,
            weight: row.weight,
          },
          after: {
            name: updated.name,
            apiBase: updated.api_base,
            modelName: updated.model_name,
            status: updated.status,
            weight: updated.weight,
          },
          apiKeyChanged: Boolean(patch.apiKey),
        },
        targetType: 'platform_apikey',
        targetId: updated.id,
        ipAddress: actor.ipAddress ?? null,
      })
    }

    return toPlatformApiKeyDto(updated)
  },

  async deleteApiKey(id: string, actor?: AuditActor) {
    const row = await findPlatformApiKeyById(id)
    if (!row) {
      throw new AppError('平台 Key 不存在', 404, 'API_KEY_NOT_FOUND')
    }
    await deletePlatformApiKey(id)
    if (actor?.operatorId) {
      await this.logAudit({
        operatorId: actor.operatorId,
        action: 'admin.apikey.delete',
        detail: {
          name: row.name,
          apiBase: row.api_base,
          modelName: row.model_name,
        },
        targetType: 'platform_apikey',
        targetId: row.id,
        ipAddress: actor.ipAddress ?? null,
      })
    }
  },

  async testApiKey(input: {
    id?: string
    apiKey?: string
    apiBase?: string
    modelName?: string
  }, actor?: AuditActor) {
    const result = await platformKeyService.testConnection(input)
    if (actor?.operatorId) {
      await this.logAudit({
        operatorId: actor.operatorId,
        action: 'admin.apikey.test',
        detail: {
          input: {
            id: input.id ?? null,
            apiBase: input.apiBase ?? result.apiBase,
            modelName: input.modelName ?? result.model,
          },
          result,
        },
        targetType: 'platform_apikey',
        targetId: input.id ?? null,
        ipAddress: actor.ipAddress ?? null,
      })
    }
    return result
  },

  async usage() {
    const rows = await listUsageLogs()
    return rows.map(toUsageLogDto)
  },

  async audit() {
    const rows = await listAuditLogs()
    return rows.map(toAuditLogDto)
  },

  async listConfig() {
    const rows = await listSystemConfigs()
    return rows.map(toSystemConfigDto)
  },

  async updateConfig(input: { key: string; value: unknown; description?: string }, actor?: AuditActor) {
    const before = await this.listConfig()
    const row = await upsertSystemConfig({
      key: input.key,
      value: input.value as SystemConfigValue,
      description: input.description ?? '',
    })
    if (actor?.operatorId) {
      await this.logAudit({
        operatorId: actor.operatorId,
        action: 'admin.config.update',
        detail: {
          key: input.key,
          before: before.find((item) => item.key === input.key)?.value ?? null,
          after: row.value,
          description: row.description,
        },
        targetType: 'system_config',
        targetId: row.id,
        ipAddress: actor.ipAddress ?? null,
      })
    }
    return toSystemConfigDto(row)
  },

  async getUsageReport(query: UsageReportQuery): Promise<UsageReportResult> {
    const granularity = query.granularity
    const startDate = query.startDate ? new Date(query.startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const endDate = query.endDate ? new Date(query.endDate) : new Date()

    const truncExpr = granularity === 'hour'
      ? "date_trunc('hour', created_at)"
      : granularity === 'day'
        ? "date_trunc('day', created_at)"
        : granularity === 'week'
          ? "date_trunc('week', created_at)"
          : "date_trunc('month', created_at)"

    const rows = await getDb()('usage_logs')
      .select(
        getDb().raw(`${truncExpr} as period`),
        getDb().raw('COALESCE(SUM(total_tokens), 0)::integer as token_usage'),
        getDb().raw('COUNT(*)::integer as api_calls'),
        getDb().raw('COUNT(DISTINCT user_id)::integer as active_users'),
      )
      .where('created_at', '>=', startDate)
      .where('created_at', '<', endDate)
      .groupByRaw('period')
      .orderBy('period', 'asc')

    const buckets: UsageReportBucket[] = (rows as Array<{
      period: Date
      token_usage: number
      api_calls: number
      active_users: number
    }>).map((row) => ({
      period: toIsoString(row.period),
      tokenUsage: row.token_usage,
      apiCalls: row.api_calls,
      activeUsers: row.active_users,
    }))

    const totals = {
      tokenUsage: buckets.reduce((sum, b) => sum + b.tokenUsage, 0),
      apiCalls: buckets.reduce((sum, b) => sum + b.apiCalls, 0),
      activeUsers: new Set(
        (await getDb()('usage_logs')
          .distinct('user_id')
          .where('created_at', '>=', startDate)
          .where('created_at', '<', endDate)
          .select('user_id') as Array<{ user_id: string }>)
      ).size,
    }

    return { granularity, buckets, totals }
  },

  async exportUsageReportCsv(query: UsageReportQuery): Promise<string> {
    const report = await this.getUsageReport(query)
    const header = 'period,tokenUsage,apiCalls,activeUsers'
    const rows = report.buckets.map(
      (b) => `${b.period},${b.tokenUsage},${b.apiCalls},${b.activeUsers}`,
    )
    return [header, ...rows].join('\n')
  },

  async getSummary(): Promise<ReportSummary> {
    const now = new Date()
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000)

    const [
      novelCount,
      chapterCount,
      userCount,
      wordStats,
      novelsByStatusRows,
      topNovels,
      topUsers,
      weeklyTrendRows,
      lastWeekStats,
      thisWeekStats,
    ] = await Promise.all([
      getDb()('novels').count<{ count: string }>('id as count').first(),
      getDb()('chapters').count<{ count: string }>('id as count').first(),
      getDb()('users').count<{ count: string }>('id as count').first(),
      getDb()('chapters')
        .select(
          getDb().raw('COALESCE(AVG(word_count), 0)::float as avg_words'),
          getDb().raw('COALESCE(SUM(word_count), 0)::bigint as total_words'),
        )
        .first(),
      getDb()('novels')
        .select('status')
        .groupBy('status')
        .count<Array<{ status: string; count: string }>>('id as count'),
      getDb()('chapters')
        .join('novels', 'novels.id', 'chapters.novel_id')
        .select(
          'chapters.novel_id',
          'novels.title as novel_title',
        )
        .groupBy('chapters.novel_id', 'novels.title')
        .count<Array<{
          novel_id: string
          novel_title: string
          count: string
        }>>('chapters.id as count')
        .sum<Array<{
          novel_id: string
          novel_title: string
          count: string
          sum: string
        }>>('chapters.word_count as sum')
        .orderBy('count', 'desc')
        .limit(5),
      getDb()('novels')
        .join('users', 'users.id', 'novels.user_id')
        .select('novels.user_id', 'users.username')
        .groupBy('novels.user_id', 'users.username')
        .count<Array<{
          user_id: string
          username: string
          novel_count: string
        }>>('novels.id as novel_count')
        .sum<Array<{
          user_id: string
          username: string
          novel_count: string
          chapter_sum: string
        }>>(
          getDb().raw(
            '(SELECT COUNT(*) FROM chapters WHERE chapters.novel_id IN (SELECT id FROM novels WHERE novels.user_id = novels.user_id)) as chapter_sum',
          ),
        )
        .orderBy('novel_count', 'desc')
        .limit(5),
      getDb()('usage_logs')
        .select(
          getDb().raw("date_trunc('day', created_at) as date"),
          getDb().raw('COALESCE(SUM(total_tokens), 0)::integer as tokens'),
          getDb().raw('COUNT(*)::integer as calls'),
        )
        .where('created_at', '>=', oneWeekAgo)
        .where('created_at', '<', now)
        .groupByRaw('date')
        .orderBy('date', 'asc'),
      Promise.all([
        getDb()('novels').where('created_at', '>=', twoWeeksAgo).where('created_at', '<', oneWeekAgo).count<{ count: string }>('id as count').first(),
        getDb()('chapters').where('created_at', '>=', twoWeeksAgo).where('created_at', '<', oneWeekAgo).count<{ count: string }>('id as count').first(),
        getDb()('users').where('created_at', '>=', twoWeeksAgo).where('created_at', '<', oneWeekAgo).count<{ count: string }>('id as count').first(),
      ]),
      Promise.all([
        getDb()('novels').where('created_at', '>=', oneWeekAgo).where('created_at', '<', now).count<{ count: string }>('id as count').first(),
        getDb()('chapters').where('created_at', '>=', oneWeekAgo).where('created_at', '<', now).count<{ count: string }>('id as count').first(),
        getDb()('users').where('created_at', '>=', oneWeekAgo).where('created_at', '<', now).count<{ count: string }>('id as count').first(),
      ]),
    ])

    // Fix top users - use a simpler query
    const topActiveUsersRows = await getDb()('novels')
      .join('users', 'users.id', 'novels.user_id')
      .leftJoin('chapters', 'chapters.novel_id', 'novels.id')
      .select(
        'novels.user_id',
        'users.username',
      )
      .groupBy('novels.user_id', 'users.username')
      .count<Array<{
        user_id: string
        username: string
        novel_count: string
        chapter_count: string
      }>>('DISTINCT novels.id as novel_count')
      .count<Array<{
        user_id: string
        username: string
        novel_count: string
        chapter_count: string
      }>>('chapters.id as chapter_count')
      .orderBy('chapter_count', 'desc')
      .limit(5)

    return {
      novelCount: Number(novelCount?.count ?? 0),
      chapterCount: Number(chapterCount?.count ?? 0),
      userCount: Number(userCount?.count ?? 0),
      avgWordCount: Math.round(Number(wordStats?.avg_words ?? 0) * 100) / 100,
      totalWordCount: Number(wordStats?.total_words ?? 0),
      avgChaptersPerNovel: Number(novelCount?.count ?? 1) > 0
        ? Number(chapterCount?.count ?? 0) / Number(novelCount?.count ?? 1)
        : 0,
      novelsByStatus: Object.fromEntries(
        novelsByStatusRows.map((r) => [r.status, Number(r.count)]),
      ),
      topNovelsByChapters: topNovels.map((r) => ({
        novelId: r.novel_id,
        novelTitle: r.novel_title,
        chapterCount: Number(r.count),
        wordCount: Number(r.sum ?? 0),
      })),
      topActiveUsers: topActiveUsersRows.map((r) => ({
        userId: r.user_id,
        username: r.username,
        novelCount: Number(r.novel_count),
        chapterCount: Number(r.chapter_count),
      })),
      weeklyTrend: (weeklyTrendRows as Array<{
        date: Date
        tokens: number
        calls: number
      }>).map((r) => ({
        date: toIsoString(r.date).slice(0, 10),
        tokens: r.tokens,
        calls: r.calls,
      })),
      growthRate: {
        novelsLastWeek: Number(lastWeekStats[0]?.count ?? 0),
        chaptersLastWeek: Number(lastWeekStats[1]?.count ?? 0),
        usersLastWeek: Number(lastWeekStats[2]?.count ?? 0),
        novelsThisWeek: Number(thisWeekStats[0]?.count ?? 0),
        chaptersThisWeek: Number(thisWeekStats[1]?.count ?? 0),
        usersThisWeek: Number(thisWeekStats[2]?.count ?? 0),
      },
    }
  },

  async logAudit(input: {
    operatorId: string | null
    action: string
    detail?: Record<string, unknown>
    targetType: string
    targetId?: string | null
    ipAddress?: string | null
  }) {
    const row = await createAuditLog({
      operator_id: input.operatorId,
      action: input.action,
      detail: input.detail ?? {},
      target_type: input.targetType,
      target_id: input.targetId ?? null,
      ip_address: input.ipAddress ?? null,
    })
    return toAuditLogDto(row)
  },
}
