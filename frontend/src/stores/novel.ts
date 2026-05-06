import { defineStore } from 'pinia'

import * as novelApi from '../api/novels'
import type { Chapter, Novel, ProjectImportRequest } from '../types/models'

export const useNovelStore = defineStore('novel', {
  state: () => ({
    novels: [] as Novel[],
    currentNovel: null as Novel | null,
    currentChapters: [] as Chapter[],
    loading: false,
  }),
  actions: {
    async fetchNovels() {
      this.loading = true
      try {
        this.novels = await novelApi.listNovels()
      } finally {
        this.loading = false
      }
    },

    async createNovel(payload: { title: string; description?: string; presetId?: string | null; wordCountTarget?: number }) {
      const result = await novelApi.createNovel(payload)
      await this.fetchNovels()
      return result
    },

    async fetchNovel(id: string) {
      const result = await novelApi.getNovel(id)
      this.currentNovel = result.novel
      this.currentChapters = result.chapters
      return result
    },

    async updateNovel(id: string, payload: Partial<Novel>) {
      const novel = await novelApi.updateNovel(id, payload)
      this.currentNovel = novel
      await this.fetchNovels()
      return novel
    },

    async extractStyleGuide(id: string) {
      const result = await novelApi.extractNovelStyleGuide(id)
      this.currentNovel = result.novel
      await this.fetchNovels()
      return result
    },

    async deleteNovel(id: string) {
      await novelApi.deleteNovel(id)
      if (this.currentNovel?.id === id) {
        this.currentNovel = null
        this.currentChapters = []
      }
      await this.fetchNovels()
    },

    async importProjectData(id: string, payload: ProjectImportRequest) {
      const result = await novelApi.importNovelData(id, payload)
      await this.fetchNovel(id)
      await this.fetchNovels()
      return result
    },
  },
})
