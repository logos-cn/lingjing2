import { randomUUID } from 'node:crypto'

import type { BackgroundAiJobDto, BackgroundAiProgressEntryDto, ExtractionJobStatus, ExtractionTriggerType } from '../types/domain.js'

interface TaskState extends BackgroundAiJobDto {
  userId: string
}

const TASK_TTL_MS = 10 * 60 * 1000
const MAX_TASKS = 200
const PREVIEW_LIMIT = 6_000
const taskMap = new Map<string, TaskState>()

function nowIso() {
  return new Date().toISOString()
}

function trimPreviewText(value: string) {
  if (value.length <= PREVIEW_LIMIT) {
    return value
  }

  return value.slice(value.length - PREVIEW_LIMIT)
}

function cleanupExpiredTasks() {
  const now = Date.now()

  for (const [taskId, task] of taskMap.entries()) {
    const updatedAt = Date.parse(task.updatedAt)
    if (!Number.isFinite(updatedAt) || now - updatedAt > TASK_TTL_MS) {
      taskMap.delete(taskId)
    }
  }
}

function createProgressEntry(input: {
  kind: 'status' | 'stream'
  title: string
  content: string
}): BackgroundAiProgressEntryDto {
  return {
    id: randomUUID(),
    kind: input.kind,
    title: input.title,
    content: input.content,
    createdAt: nowIso(),
  }
}

function touchTask(taskId: string, patch: Partial<TaskState>) {
  const current = taskMap.get(taskId)
  if (!current) {
    return null
  }

  const next = {
    ...current,
    ...patch,
    updatedAt: nowIso(),
  }

  taskMap.set(taskId, next)
  return next
}

export const aiTaskService = {
  registerExtractionTask(input: {
    id: string
    userId: string
    novelId: string
    novelTitle: string
    chapterId: string
    chapterTitle: string
    triggerType: ExtractionTriggerType
    status?: ExtractionJobStatus
  }) {
    cleanupExpiredTasks()

    // Evict oldest completed/failed tasks when map exceeds cap
    if (taskMap.size >= MAX_TASKS) {
      const entries = Array.from(taskMap.entries()).sort(
        (a, b) => Date.parse(a[1].updatedAt) - Date.parse(b[1].updatedAt),
      )
      for (const [id] of entries.slice(0, entries.length - Math.floor(MAX_TASKS * 0.7))) {
        taskMap.delete(id)
      }
    }

    const createdAt = nowIso()
    taskMap.set(input.id, {
      id: input.id,
      kind: 'extraction',
      userId: input.userId,
      novelId: input.novelId,
      novelTitle: input.novelTitle,
      chapterId: input.chapterId,
      chapterTitle: input.chapterTitle,
      status: input.status ?? 'queued',
      triggerType: input.triggerType,
      errorMessage: null,
      stageLabel: '排队中',
      detailText: '任务已经提交到后台，正在等待开始处理。',
      previewText: '',
      progressEntries: [
        createProgressEntry({
          kind: 'status',
          title: '任务已创建',
          content: '后台已经接收任务，稍后会开始整理角色卡、世界书和事件库。',
        }),
      ],
      createdAt,
      updatedAt: createdAt,
    })
  },

  setExtractionStage(taskId: string, input: {
    status?: ExtractionJobStatus
    stageLabel: string
    detailText: string
    addEntry?: boolean
  }) {
    const task = touchTask(taskId, {
      ...(input.status ? { status: input.status } : {}),
      stageLabel: input.stageLabel,
      detailText: input.detailText,
    })

    if (!task || input.addEntry === false) {
      return
    }

    task.progressEntries = [
      ...task.progressEntries,
      createProgressEntry({
        kind: 'status',
        title: input.stageLabel,
        content: input.detailText,
      }),
    ]

    taskMap.set(taskId, {
      ...task,
      updatedAt: nowIso(),
    })
  },

  appendExtractionPreview(taskId: string, text: string) {
    if (!text) {
      return
    }

    const task = taskMap.get(taskId)
    if (!task) {
      return
    }

    const nextPreview = trimPreviewText(`${task.previewText}${text}`)
    const existingStreamEntryIndex = [...task.progressEntries].reverse().findIndex((entry) => entry.kind === 'stream')
    const streamEntryIndex =
      existingStreamEntryIndex < 0 ? -1 : task.progressEntries.length - existingStreamEntryIndex - 1

    const nextEntries = [...task.progressEntries]
    if (streamEntryIndex >= 0) {
      nextEntries[streamEntryIndex] = {
        ...nextEntries[streamEntryIndex],
        content: nextPreview,
      }
    } else {
      nextEntries.push(
        createProgressEntry({
          kind: 'stream',
          title: 'AI 返回内容',
          content: nextPreview,
        }),
      )
    }

    taskMap.set(taskId, {
      ...task,
      previewText: nextPreview,
      progressEntries: nextEntries,
      updatedAt: nowIso(),
    })
  },

  completeExtractionTask(taskId: string, detailText: string) {
    const task = touchTask(taskId, {
      status: 'completed',
      stageLabel: '已完成',
      detailText,
    })

    if (!task) {
      return
    }

    task.progressEntries = [
      ...task.progressEntries,
      createProgressEntry({
        kind: 'status',
        title: '抽取完成',
        content: detailText,
      }),
    ]

    taskMap.set(taskId, {
      ...task,
      updatedAt: nowIso(),
    })
  },

  failExtractionTask(taskId: string, message: string) {
    const task = touchTask(taskId, {
      status: 'failed',
      errorMessage: message,
      stageLabel: '处理失败',
      detailText: message,
    })

    if (!task) {
      return
    }

    task.progressEntries = [
      ...task.progressEntries,
      createProgressEntry({
        kind: 'status',
        title: '处理失败',
        content: message,
      }),
    ]

    taskMap.set(taskId, {
      ...task,
      updatedAt: nowIso(),
    })
  },

  listActiveTasksForUser(userId: string) {
    cleanupExpiredTasks()

    return Array.from(taskMap.values())
      .filter((task) => task.userId === userId && (task.status === 'queued' || task.status === 'processing'))
      .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))
      .map(({ userId: _userId, ...task }) => task)
  },

  getTask(taskId: string) {
    cleanupExpiredTasks()
    const task = taskMap.get(taskId)
    if (!task) {
      return null
    }

    const { userId: _userId, ...rest } = task
    return rest
  },
}
