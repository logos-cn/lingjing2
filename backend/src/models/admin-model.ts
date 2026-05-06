import { getDb } from '../database/knex.js'
import type {
  AuditLogRow,
  PlatformApiKeyRow,
  SystemConfigRow,
  UsageLogRow,
  UserRow,
} from '../types/domain.js'

function toJsonValue(value: SystemConfigRow['value']) {
  return JSON.stringify(value)
}

export async function listUsers() {
  return getDb()<UserRow>('users').orderBy('created_at', 'desc')
}

export async function createPlatformApiKey(input: Omit<PlatformApiKeyRow, 'id' | 'daily_calls' | 'daily_tokens' | 'total_tokens' | 'created_at' | 'updated_at'>) {
  const [row] = await getDb()<PlatformApiKeyRow>('platform_apikeys')
    .insert({
      ...input,
      daily_calls: 0,
      daily_tokens: 0,
      total_tokens: 0,
    })
    .returning('*')

  return row
}

export async function listPlatformApiKeys() {
  return getDb()<PlatformApiKeyRow>('platform_apikeys').orderBy('created_at', 'desc')
}

export async function findPlatformApiKeyById(id: string) {
  return (await getDb()<PlatformApiKeyRow>('platform_apikeys').where({ id }).first()) ?? null
}

export async function updatePlatformApiKey(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<PlatformApiKeyRow>('platform_apikeys')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function deletePlatformApiKey(id: string) {
  await getDb()('platform_apikeys').where({ id }).delete()
}

export async function createUsageLog(input: Omit<UsageLogRow, 'id' | 'created_at'>) {
  const [row] = await getDb()<UsageLogRow>('usage_logs').insert(input).returning('*')
  return row
}

export async function listUsageLogs() {
  return getDb()<UsageLogRow>('usage_logs').orderBy('created_at', 'desc').limit(500)
}

export async function createAuditLog(input: Omit<AuditLogRow, 'id' | 'created_at'>) {
  const [row] = await getDb()<AuditLogRow>('audit_logs').insert(input).returning('*')
  return row
}

export async function listAuditLogs() {
  return getDb()<AuditLogRow>('audit_logs').orderBy('created_at', 'desc').limit(500)
}

export async function listSystemConfigs() {
  return getDb()<SystemConfigRow>('system_config').orderBy('key', 'asc')
}

export async function findSystemConfigByKey(key: string) {
  return (await getDb()<SystemConfigRow>('system_config').where({ key }).first()) ?? null
}

export async function upsertSystemConfig(input: {
  key: string
  value: SystemConfigRow['value']
  description: string
}) {
  const existing = await findSystemConfigByKey(input.key)
  if (!existing) {
    const [row] = await getDb()<SystemConfigRow>('system_config')
      .insert({
        ...input,
        value: toJsonValue(input.value),
      })
      .returning('*')
    return row
  }

  const [row] = await getDb()<SystemConfigRow>('system_config')
    .where({ key: input.key })
    .update({
      value: toJsonValue(input.value),
      description: input.description,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row
}
