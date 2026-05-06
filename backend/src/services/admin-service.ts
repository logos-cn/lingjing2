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
