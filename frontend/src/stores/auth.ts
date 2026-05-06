import { defineStore } from 'pinia'

import * as authApi from '../api/auth'
import type { SafeUser, SessionPayload } from '../types/models'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    ready: false,
    loading: false,
    user: null as SafeUser | null,
    availableModels: [] as SessionPayload['availableModels'],
    defaultModel: 'deepseek-chat',
    announcement: '',
  }),
  getters: {
    isAuthenticated: (state) => Boolean(state.user),
    isAdmin: (state) => state.user?.role === 'admin',
  },
  actions: {
    async ensureSession(force = false) {
      if (this.ready && !force) {
        return
      }

      try {
        this.loading = true
        const session = await authApi.getSession()
        this.user = session.user
        this.availableModels = session.availableModels
        this.defaultModel = session.defaultModel
        this.announcement = session.announcement
      } catch {
        this.user = null
      } finally {
        this.ready = true
        this.loading = false
      }
    },

    async login(payload: { username: string; password: string }) {
      const result = await authApi.login(payload)
      this.user = result.user
      await this.ensureSession(true)
      return result
    },

    async register(payload: { username: string; password: string; inviteCode?: string }) {
      const result = await authApi.register(payload)
      this.user = result.user
      await this.ensureSession(true)
      return result
    },

    async logout() {
      await authApi.logout()
      this.user = null
      this.ready = true
    },

    async updateSettings(payload: {
      ownApiKey?: string | null
      ownApiBase?: string | null
      ownApiModel?: string | null
      dailyTokenLimit?: number
    }) {
      this.user = await authApi.updateSettings(payload)
      await this.ensureSession(true)
    },

    async updateProfile(payload: {
      nickname?: string | null
      avatarUrl?: string | null
    }) {
      this.user = await authApi.updateProfile(payload)
    },
  },
})
