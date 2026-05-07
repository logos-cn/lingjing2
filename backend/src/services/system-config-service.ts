import { appConfig } from '../config/env.js'
import { findSystemConfigByKey, listSystemConfigs, upsertSystemConfig } from '../models/admin-model.js'
import { toSystemConfigDto } from '../models/mappers.js'
import type { SystemConfigValue } from '../types/domain.js'

export const systemConfigService = {
  async list() {
    const rows = await listSystemConfigs()
    return rows.map(toSystemConfigDto)
  },

  async getValue<T extends SystemConfigValue>(key: string, fallback: T): Promise<T> {
    const row = await findSystemConfigByKey(key)
    return (row?.value as T | undefined) ?? fallback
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
