import { defineStore } from 'pinia'

import * as novelApi from '../api/novels'
import type { NovelEvent } from '../types/models'

export const useEventLibraryStore = defineStore('event-library', {
  state: () => ({
    events: [] as NovelEvent[],
  }),
  actions: {
    async fetch(novelId: string) {
      this.events = await novelApi.listEvents(novelId)
      return this.events
    },
    async create(
      novelId: string,
      payload: {
        title: string
        summary: string
        keywords?: string[]
      },
    ) {
      const entry = await novelApi.createEvent(novelId, payload)
      await this.fetch(novelId)
      return entry
    },
    async update(novelId: string, eventId: string, payload: Partial<NovelEvent>) {
      const entry = await novelApi.updateEvent(novelId, eventId, payload)
      await this.fetch(novelId)
      return entry
    },
    async remove(novelId: string, eventId: string) {
      await novelApi.deleteEvent(novelId, eventId)
      await this.fetch(novelId)
    },
    async confirm(novelId: string, eventId: string) {
      const entry = await novelApi.confirmEvent(novelId, eventId)
      await this.fetch(novelId)
      return entry
    },
  },
})
