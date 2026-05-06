import { defineStore } from 'pinia'

import * as novelApi from '../api/novels'
import type { Chapter, Snapshot } from '../types/models'

export const useChapterStore = defineStore('chapter', {
  state: () => ({
    chapters: [] as Chapter[],
    activeChapter: null as Chapter | null,
    history: [] as Snapshot[],
    loading: false,
  }),
  actions: {
    async fetchChapters(novelId: string) {
      const activeId = this.activeChapter?.id ?? null
      this.loading = true
      try {
        this.chapters = await novelApi.listChapters(novelId)
      } finally {
        this.loading = false
      }
      if (activeId) {
        this.activeChapter = this.chapters.find((item) => item.id === activeId) ?? this.chapters[0] ?? null
      } else {
        this.activeChapter = this.chapters[0] ?? null
      }
      return this.chapters
    },

    async selectChapter(novelId: string, chapterId: string) {
      this.activeChapter = await novelApi.getChapter(novelId, chapterId)
      return this.activeChapter
    },

    async createChapter(novelId: string, payload: { title: string; plotDirective?: string }) {
      const chapter = await novelApi.createChapter(novelId, payload)
      await this.fetchChapters(novelId)
      this.activeChapter = this.chapters.find((item) => item.id === chapter.id) ?? chapter
      return this.activeChapter
    },

    async saveChapter(novelId: string, chapterId: string, payload: Partial<Chapter> & { triggerType?: 'manual_save' | 'auto_save' }) {
      const chapter = await novelApi.updateChapter(novelId, chapterId, payload)
      this.activeChapter = chapter
      this.chapters = this.chapters.map((item) => (item.id === chapter.id ? chapter : item))
      return chapter
    },

    async deleteChapter(novelId: string, chapterId: string) {
      await novelApi.deleteChapter(novelId, chapterId)
      await this.fetchChapters(novelId)
    },

    async reorder(novelId: string, orderedIds: string[]) {
      const activeId = this.activeChapter?.id ?? null
      this.chapters = await novelApi.reorderChapters(novelId, orderedIds)
      if (activeId) {
        this.activeChapter = this.chapters.find((item) => item.id === activeId) ?? this.chapters[0] ?? null
      }
      return this.chapters
    },

    async fetchHistory(novelId: string, chapterId: string) {
      this.history = await novelApi.getChapterHistory(novelId, chapterId)
      return this.history
    },

    async restore(novelId: string, chapterId: string, snapshotId: string) {
      const chapter = await novelApi.restoreSnapshot(novelId, chapterId, snapshotId)
      this.activeChapter = chapter
      this.chapters = this.chapters.map((item) => (item.id === chapter.id ? chapter : item))
      return chapter
    },
  },
})
