import { randomUUID } from 'node:crypto'

import type { BackgroundAiJobDto, BackgroundAiProgressEntryDto, ExtractionJobStatus, ExtractionTriggerType } from '../types/domain.js'
import { getRedis } from './redis-service.js'

interface TaskState extends BackgroundAiJobDto {
  userId: string
}

const TASK_TTL_MS = 10 * 60 * 1000
const REDIS_KEY_PREFIX = 'task:'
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

async function syncTaskToRedis(taskId: string, task: TaskState) {
  const redis = await getRedis()
  if (!redis) return
  try {
    await redis.set(`${REDIS_KEY_PREFIX}${taskId}`, JSON.stringify(task), 'EX', 600)
  } catch {
    // Redis is optional — persistence failures are non-fatal
  }
}

async function loadTaskFromRedis(taskId: string): Promise<TaskState | null> {
  const redis = await getRedis()
  if (!redis) return null
  try {
    const raw = await redis.get(`${REDIS_KEY_PREFIX}${taskId}`)
    if (!raw) return null
    return JSON.parse(raw) as TaskState
  } catch {
    return null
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
  syncTaskToRedis(taskId, next)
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
    syncTaskToRedis(input.id, taskMap.get(input.id)!)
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
    syncTaskToRedis(taskId, taskMap.get(taskId)!)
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
    syncTaskToRedis(taskId, taskMap.get(taskId)!)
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
    syncTaskToRedis(taskId, taskMap.get(taskId)!)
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
    syncTaskToRedis(taskId, taskMap.get(taskId)!)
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
    let task = taskMap.get(taskId)
    if (task) {
      const { userId: _userId, ...rest } = task
      return rest
    }

    // Try Redis fallback — tasks survive PM2 restarts
    return loadTaskFromRedis(taskId).then((redisTask) => {
      if (!redisTask) return null
      taskMap.set(taskId, redisTask)
      const { userId: _userId, ...rest } = redisTask
      return rest
    })
  },
}
