import { defineStore } from 'pinia'

import * as novelApi from '../api/novels'
import type { AiTaskItem, BackgroundAiJob, BackgroundAiProgressEntry, LocalAiTaskKind } from '../types/models'

const POLL_INTERVAL_MS = 1500
const PANEL_OPEN_STORAGE_KEY = 'lingjing.aiStatusPanelOpen'
const LOCAL_TASK_RETENTION_MS = 2 * 60 * 1000

function readStoredBoolean(key: string, fallback: boolean) {
  if (typeof window === 'undefined') {
    return fallback
  }

  const raw = window.localStorage.getItem(key)
  if (raw == null) {
    return fallback
  }

  return raw === 'true'
}

function writeStoredBoolean(key: string, value: boolean) {
  if (typeof window === 'undefined') {
    return
  }

  window.localStorage.setItem(key, String(value))
}

function nowIso() {
  return new Date().toISOString()
}

function createProgressEntry(input: {
  title: string
  content: string
  kind?: BackgroundAiProgressEntry['kind']
}): BackgroundAiProgressEntry {
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `ai-progress-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    kind: input.kind ?? 'status',
    title: input.title,
    content: input.content,
    createdAt: nowIso(),
  }
}

function localTaskTitle(kind: LocalAiTaskKind) {
  if (kind === 'generate-chapter') return '正在生成正文'
  if (kind === 'continue-writing') return '正在续写正文'
  if (kind === 'rewrite-selection') return '正在重写选区'
  if (kind === 'expand-selection') return '正在扩写选区'
  if (kind === 'polish-selection') return '正在润色选区'
  if (kind === 'style-guide-extraction') return '正在提取文风'
  if (kind === 'worldbook-assistant') return '世界书助手正在整理'
  return 'AI 助手正在回复'
}

function localTaskDetail(kind: LocalAiTaskKind) {
  if (kind === 'generate-chapter') return 'AI 正在根据章节标题、剧情指导和上下文生成本章正文。'
  if (kind === 'continue-writing') return 'AI 正在沿着当前章节内容继续往下写。'
  if (kind === 'rewrite-selection') return 'AI 正在根据你选中的内容生成改写稿。'
  if (kind === 'expand-selection') return 'AI 正在扩展你选中的内容。'
  if (kind === 'polish-selection') return 'AI 正在润色你选中的内容。'
  if (kind === 'style-guide-extraction') return 'AI 正在分析最近最多 100 章正文，并整理成可直接复用的文风规范。'
  if (kind === 'worldbook-assistant') return 'AI 正在根据你的要求直接整理世界书条目。'
  return 'AI 正在参考当前章节内容回复你的问题。'
}

function toServerTask(job: BackgroundAiJob): AiTaskItem {
  return {
    id: job.id,
    source: 'server',
    kind: 'extraction',
    title: '后台资料抽取',
    novelId: job.novelId,
    novelTitle: job.novelTitle,
    chapterId: job.chapterId,
    chapterTitle: job.chapterTitle,
    status: job.status,
    stageLabel: job.stageLabel,
    detailText: job.detailText,
    previewText: job.previewText,
    progressEntries: job.progressEntries,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  }
}

export const useBackgroundAiStore = defineStore('background-ai', {
  state: () => ({
    jobs: [] as BackgroundAiJob[],
    localTasks: [] as AiTaskItem[],
    panelOpen: readStoredBoolean(PANEL_OPEN_STORAGE_KEY, false),
    loading: false,
    pollingTimer: null as number | null,
  }),
  getters: {
    hasActiveJobs: (state) =>
      state.jobs.length > 0 || state.localTasks.some((task) => task.status === 'queued' || task.status === 'processing'),
    activeCount: (state) =>
      state.jobs.length + state.localTasks.filter((task) => task.status === 'queued' || task.status === 'processing').length,
    primaryJob: (state) =>
      [...state.localTasks, ...state.jobs.map(toServerTask)]
        .filter((task) => task.status === 'queued' || task.status === 'processing')
        .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))[0] ?? null,
    visibleTasks: (state) => {
      const cutoff = Date.now() - LOCAL_TASK_RETENTION_MS
      const localTasks = state.localTasks.filter((task) => Date.parse(task.updatedAt) >= cutoff)
      return [...localTasks, ...state.jobs.map(toServerTask)].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))
    },
  },
  actions: {
    async fetch() {
      try {
        this.loading = true
        this.jobs = await novelApi.listActiveBackgroundJobs()
      } catch {
        this.jobs = []
      } finally {
        this.loading = false
        this.cleanupLocalTasks()
      }

      return this.jobs
    },

    togglePanel() {
      this.panelOpen = !this.panelOpen
      writeStoredBoolean(PANEL_OPEN_STORAGE_KEY, this.panelOpen)
    },

    setPanelOpen(value: boolean) {
      this.panelOpen = value
      writeStoredBoolean(PANEL_OPEN_STORAGE_KEY, value)
    },

    startPolling() {
      if (typeof window === 'undefined' || this.pollingTimer != null) {
        return
      }

      void this.fetch()
      this.pollingTimer = window.setInterval(() => {
        void this.fetch()
      }, POLL_INTERVAL_MS)
    },
    stopPolling() {
      if (this.pollingTimer != null && typeof window !== 'undefined') {
        window.clearInterval(this.pollingTimer)
      }
      this.pollingTimer = null
    },
    reset() {
      this.stopPolling()
      this.jobs = []
      this.localTasks = []
      this.panelOpen = false
      writeStoredBoolean(PANEL_OPEN_STORAGE_KEY, false)
      this.loading = false
    },

    startLocalTask(input: {
      kind: LocalAiTaskKind
      novelId: string
      novelTitle: string
      chapterId: string
      chapterTitle: string
    }) {
      const createdAt = nowIso()
      const task: AiTaskItem = {
        id: globalThis.crypto?.randomUUID?.() ?? `ai-task-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        source: 'local',
        kind: input.kind,
        title: localTaskTitle(input.kind),
        novelId: input.novelId,
        novelTitle: input.novelTitle,
        chapterId: input.chapterId,
        chapterTitle: input.chapterTitle,
        status: 'processing',
        stageLabel: '正在处理',
        detailText: localTaskDetail(input.kind),
        previewText: '',
        progressEntries: [
          createProgressEntry({
            title: '任务已开始',
            content: localTaskDetail(input.kind),
          }),
        ],
        errorMessage: null,
        createdAt,
        updatedAt: createdAt,
      }

      this.localTasks.unshift(task)
      return task.id
    },

    appendLocalTaskPreview(taskId: string, text: string, reasoning?: string, mode: 'append' | 'replace' = 'append') {
      if (!text && !reasoning) {
        return
      }

      this.localTasks = this.localTasks.map((task) => {
        if (task.id !== taskId) {
          return task
        }

        const nextPreview = (mode === 'replace' ? text : `${task.previewText}${text}`).slice(-6000)
        const nextEntries = [...task.progressEntries]
        const streamIndex = nextEntries.findIndex((entry) => entry.kind === 'stream')
        const streamContent = nextPreview || reasoning || ''

        if (streamContent) {
          if (streamIndex >= 0) {
            nextEntries[streamIndex] = {
              ...nextEntries[streamIndex],
              content: streamContent,
            }
          } else {
            nextEntries.push(
              createProgressEntry({
                title: 'AI 返回内容',
                content: streamContent,
                kind: 'stream',
              }),
            )
          }
        }

        return {
          ...task,
          previewText: nextPreview,
          progressEntries: nextEntries,
          updatedAt: nowIso(),
        }
      })
    },

    appendLocalTaskStatus(taskId: string, title: string, content: string) {
      if (!content.trim()) {
        return
      }

      this.localTasks = this.localTasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              progressEntries: [
                ...task.progressEntries,
                createProgressEntry({
                  title,
                  content,
                }),
              ],
              updatedAt: nowIso(),
            }
          : task,
      )
    },

    completeLocalTask(taskId: string, detailText: string) {
      this.localTasks = this.localTasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              status: 'completed',
              stageLabel: '已完成',
              detailText,
              progressEntries: [
                ...task.progressEntries,
                createProgressEntry({
                  title: '任务已完成',
                  content: detailText,
                }),
              ],
              updatedAt: nowIso(),
            }
          : task,
      )
      this.cleanupLocalTasks()
    },

    failLocalTask(taskId: string, message: string) {
      this.localTasks = this.localTasks.map((task) =>
        task.id === taskId
          ? {
              ...task,
              status: 'failed',
              stageLabel: '处理失败',
              detailText: message,
              errorMessage: message,
              progressEntries: [
                ...task.progressEntries,
                createProgressEntry({
                  title: '处理失败',
                  content: message,
                }),
              ],
              updatedAt: nowIso(),
            }
          : task,
      )
      this.cleanupLocalTasks()
    },

    cleanupLocalTasks() {
      const cutoff = Date.now() - LOCAL_TASK_RETENTION_MS
      this.localTasks = this.localTasks.filter((task) => {
        if (task.status === 'queued' || task.status === 'processing') {
          return true
        }

        return Date.parse(task.updatedAt) >= cutoff
      })
    },
  },
})
