import { defineStore } from 'pinia'

import * as novelApi from '../api/novels'
import type { ExtractionChange, ExtractionJob, ManualExtractionResult } from '../types/models'

export const useExtractionStore = defineStore('extraction', {
  state: () => ({
    jobs: [] as ExtractionJob[],
    changes: [] as ExtractionChange[],
  }),
  actions: {
    async fetchJobs(novelId: string) {
      this.jobs = await novelApi.listExtractionJobs(novelId)
      return this.jobs
    },
    async fetchChanges(novelId: string) {
      this.changes = await novelApi.listExtractionChanges(novelId)
      return this.changes
    },
    async trigger(novelId: string, payload: { chapterId: string; triggerType?: string }) {
      const job = await novelApi.triggerExtraction(novelId, payload)
      await this.fetchJobs(novelId)
      await this.fetchChanges(novelId)
      return job
    },
    async runManual(novelId: string, entityType: ManualExtractionResult['entityType']) {
      const result = await novelApi.runManualExtraction(novelId, { entityType })
      await this.fetchJobs(novelId)
      await this.fetchChanges(novelId)
      return result
    },
    async accept(novelId: string, changeId: string, overrides?: Record<string, unknown>) {
      const change = await novelApi.acceptExtractionChange(novelId, changeId, overrides)
      await this.fetchChanges(novelId)
      return change
    },
    async reject(novelId: string, changeId: string) {
      const change = await novelApi.rejectExtractionChange(novelId, changeId)
      await this.fetchChanges(novelId)
      return change
    },
    async batch(novelId: string, mode: 'accept' | 'reject', changeIds: string[]) {
      const result =
        mode === 'accept'
          ? await novelApi.batchAcceptExtraction(novelId, changeIds)
          : await novelApi.batchRejectExtraction(novelId, changeIds)
      await this.fetchChanges(novelId)
      return result
    },
  },
})
