import { defineStore } from 'pinia'

import * as adminApi from '../api/admin'
import type { ApiKeyTestResult, AuditLog, PlatformApiKey, SafeUser, SystemConfig, UsageLog } from '../types/models'

export const useAdminStore = defineStore('admin', {
  state: () => ({
    dashboard: {
      users: 0,
      novels: 0,
      chapters: 0,
      totalTokens: 0,
    },
    users: [] as SafeUser[],
    apiKeys: [] as PlatformApiKey[],
    usage: [] as UsageLog[],
    audit: [] as AuditLog[],
    config: [] as SystemConfig[],
  }),
  actions: {
    async fetchDashboard() {
      this.dashboard = await adminApi.getDashboard()
    },
    async fetchUsers() {
      this.users = await adminApi.listUsers()
    },
    async createUser(payload: {
      username: string
      password: string
      role?: 'user' | 'admin'
      status?: 'active' | 'banned'
      dailyTokenLimit?: number
    }) {
      const user = await adminApi.createUser(payload)
      await this.fetchUsers()
      return user
    },
    async updateUser(id: string, payload: Record<string, unknown>) {
      const user = await adminApi.updateUser(id, payload)
      await this.fetchUsers()
      return user
    },
    async deleteUser(id: string) {
      await adminApi.deleteUser(id)
      await this.fetchUsers()
    },
    async fetchApiKeys() {
      this.apiKeys = await adminApi.listApiKeys()
    },
    async createApiKey(payload: Record<string, unknown>) {
      const key = await adminApi.createApiKey(payload)
      await this.fetchApiKeys()
      return key
    },
    async testApiKey(payload: Record<string, unknown>) {
      return adminApi.testApiKey(payload) as Promise<ApiKeyTestResult>
    },
    async updateApiKey(id: string, payload: Record<string, unknown>) {
      const key = await adminApi.updateApiKey(id, payload)
      await this.fetchApiKeys()
      return key
    },
    async deleteApiKey(id: string) {
      await adminApi.deleteApiKey(id)
      await this.fetchApiKeys()
    },
    async fetchUsage() {
      this.usage = await adminApi.listUsage()
    },
    async fetchAudit() {
      this.audit = await adminApi.listAudit()
    },
    async fetchConfig() {
      this.config = await adminApi.listConfig()
    },
    async updateConfig(payload: { key: string; value: unknown; description?: string }) {
      const row = await adminApi.updateConfig(payload)
      await this.fetchConfig()
      return row
    },
  },
})
