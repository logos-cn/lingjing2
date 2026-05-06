import { defineStore } from 'pinia'

export const useEditorStore = defineStore('editor', {
  state: () => ({
    content: '',
    plotDirective: '',
    dirty: false,
    saving: false,
    streaming: false,
    lastSavedAt: '' as string | null,
  }),
  actions: {
    loadChapter(content: string, plotDirective: string) {
      this.content = content
      this.plotDirective = plotDirective
      this.dirty = false
      this.streaming = false
    },
    setContent(content: string) {
      this.content = content
      this.dirty = true
    },
    setPlotDirective(value: string) {
      this.plotDirective = value
      this.dirty = true
    },
    markSaved() {
      this.dirty = false
      this.saving = false
      this.lastSavedAt = new Date().toISOString()
    },
    startSaving() {
      this.saving = true
    },
    startStreaming(base = '') {
      this.content = base
      this.streaming = true
    },
    applyToken(token: string) {
      this.content += token
    },
    stopStreaming() {
      this.streaming = false
    },
  },
})
