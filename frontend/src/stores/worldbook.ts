import { defineStore } from 'pinia'

import * as novelApi from '../api/novels'
import type { WorldEntry } from '../types/models'

export const useWorldbookStore = defineStore('worldbook', {
  state: () => ({
    entries: [] as WorldEntry[],
  }),
  actions: {
    async fetch(novelId: string) {
      this.entries = await novelApi.listWorldEntries(novelId)
      return this.entries
    },
    async create(novelId: string, payload: Partial<WorldEntry> & { category: string; name: string }) {
      const entry = await novelApi.createWorldEntry(novelId, payload)
      await this.fetch(novelId)
      return entry
    },
    async update(novelId: string, entryId: string, payload: Partial<WorldEntry>) {
      const entry = await novelApi.updateWorldEntry(novelId, entryId, payload)
      await this.fetch(novelId)
      return entry
    },
    async remove(novelId: string, entryId: string) {
      await novelApi.deleteWorldEntry(novelId, entryId)
      await this.fetch(novelId)
    },
    async confirm(novelId: string, entryId: string) {
      const entry = await novelApi.confirmWorldEntry(novelId, entryId)
      await this.fetch(novelId)
      return entry
    },
  },
})
