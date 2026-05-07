import { appConfig } from '../config/env.js'
import { findSystemConfigByKey, listSystemConfigs, upsertSystemConfig } from '../models/admin-model.js'
import { toSystemConfigDto } from '../models/mappers.js'
import type { SystemConfigValue } from '../types/domain.js'

const CACHE_TTL_MS = 5_000

interface CacheEntry<T> {
  value: T
  until: number
}

const cache = new Map<string, CacheEntry<unknown>>()

export const systemConfigService = {
  async list() {
    const rows = await listSystemConfigs()
    return rows.map(toSystemConfigDto)
  },

  async getValue<T extends SystemConfigValue>(key: string, fallback: T): Promise<T> {
    const cached = cache.get(key) as CacheEntry<T> | undefined
    if (cached && cached.until > Date.now()) {
      return cached.value
    }

    const row = await findSystemConfigByKey(key)
    const value = (row?.value as T | undefined) ?? fallback
    cache.set(key, { value, until: Date.now() + CACHE_TTL_MS })
    return value
  },

  async canRegister() {
    return this.getValue('registration_open', appConfig.registrationOpen)
  },

  async getRegistrationMode() {
    return this.getValue<'open' | 'invite'>('registration_mode', 'open')
  },

  async getInviteCode() {
    return this.getValue('invite_code', '')
  },

  async getRegistrationPolicy() {
    return {
      registrationOpen: await this.canRegister(),
      registrationMode: await this.getRegistrationMode(),
      inviteCode: await this.getInviteCode(),
    }
  },

  async availableModels() {
    return this.getValue('available_models', appConfig.availableModels)
  },

  async getDefaultRateLimit() {
    return this.getValue('default_rate_limit', appConfig.defaultRateLimit)
  },

  async isMaintenanceMode() {
    return this.getValue('maintenance_mode', false)
  },

  async update(key: string, value: SystemConfigValue, description: string) {
    const row = await upsertSystemConfig({ key, value, description })
    return toSystemConfigDto(row)
  },
}
