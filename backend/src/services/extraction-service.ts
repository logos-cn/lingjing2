import { performance } from 'node:perf_hooks'

import {
  createExtractionChange,
  createExtractionJob,
  findActiveExtractionJobByChapter,
  findChangeByIdInNovel,
  findExtractionChangeById,
  findExtractionJobById,
  findLatestCompletedExtractionJobByChapter,
  listActiveExtractionJobsByUser,
  listCompletedExtractionJobsByNovel,
  listExtractionChangesByJobIds,
  listExtractionChangesByNovel,
  listExtractionJobsByNovel,
  listPendingExtractionChangesByNovel,
  updateExtractionChange,
  updateExtractionJob,
} from '../models/extraction-model.js'
import { listChaptersByNovel } from '../models/chapter-model.js'
import {
  createEvent,
  createCharacter,
  createWorldEntry,
  findEventById,
  findCharacterById,
  findWorldEntryById,
  listEventsByNovel,
  listCharactersByNovel,
  listWorldEntriesByNovel,
  updateEvent,
  updateCharacter,
  updateWorldEntry,
} from '../models/library-model.js'
import { findNovelById, findNovelByIdForUser } from '../models/novel-model.js'
import { toExtractionChangeDto, toExtractionJobDto } from '../models/mappers.js'
import { AppError } from '../utils/errors.js'
import type { ExtractionChangeRow, ExtractionEntityType } from '../types/domain.js'
import { clipText, estimateTokens, htmlToPlainText } from '../utils/text.js'
import { enqueueExtraction, registerExtractionProcessor } from './queue-service.js'
import { chapterService } from './chapter-service.js'
import { aiTaskService } from './ai-task-service.js'
import {
  buildExtractionMessages,
  buildMockExtraction,
  findMatchingCharacter,
  findMatchingEvent,
  findMatchingWorldEntry,
  normalizeEntityKey,
  parseExtractionPayload,
  prepareCharacterChange,
  prepareEventChange,
  prepareWorldEntryChange,
  toCharacterCreateInput,
  toLockedCharacterUpdatePatch,
  toEventCreateInput,
  toEventUpdatePatch,
  toWorldEntryCreateInput,
  toWorldEntryUpdatePatch,
  type ExtractionPayload,
  type PreparedExtractionChange,
} from './extraction-helpers.js'
import { platformKeyService } from './platform-key-service.js'
import { usageService } from './usage-service.js'

const MANUAL_BOOK_MAX_CONTENT_LENGTH = 900_000
const SINGLE_CHAPTER_INITIAL_OUTPUT_TOKENS = 6_000
const SINGLE_CHAPTER_MAX_OUTPUT_TOKENS = 12_000
const MANUAL_BOOK_INITIAL_OUTPUT_TOKENS: Record<ExtractionEntityType, number> = {
  character: 12_000,
  world_entry: 16_000,
  event: 10_000,
}
const MANUAL_BOOK_MAX_OUTPUT_TOKENS: Record<ExtractionEntityType, number> = {
  character: 20_000,
  world_entry: 28_000,
  event: 16_000,
}
const STALE_ACTIVE_EXTRACTION_JOB_MS = 30 * 60 * 1_000
const STALE_ACTIVE_EXTRACTION_JOB_MESSAGE = '后台抽取任务长时间未继续执行，系统已自动结束，请重新发起抽取。'

async function requestExtractionFromModel(input: {
  apiBase: string
  apiKey: string
  model: string
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  maxTokens: number
  maxTokensCeiling?: number
  onText?: (text: string) => Promise<void> | void
  onRetry?: (detailText: string) => Promise<void> | void
}) {
  const attemptOptions = [
    { useJsonMode: true, disableThinking: true },
    { useJsonMode: true, disableThinking: false },
    { useJsonMode: false, disableThinking: false },
  ] as const
  const maxTokensCeiling = Math.max(input.maxTokens, input.maxTokensCeiling ?? input.maxTokens)

  async function performRequest(currentAttempt: (typeof attemptOptions)[number], maxTokens: number) {
    const response = await fetch(`${input.apiBase}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.apiKey}`,
      },
      body: JSON.stringify({
        model: input.model,
        messages: input.messages,
        stream: true,
        temperature: 0.2,
        top_p: 1,
        max_tokens: maxTokens,
        ...(currentAttempt.useJsonMode
          ? {
              response_format: {
                type: 'json_object',
              },
            }
          : {}),
        ...(currentAttempt.disableThinking
          ? {
              thinking: {
                type: 'disabled',
              },
            }
          : {}),
        stream_options: {
          include_usage: true,
        },
      }),
    })

    if (!response.ok) {
      const errorText = await response.text().catch(() => '')
      const compactError = errorText.replace(/\s+/g, ' ').trim()
      if (response.status === 400) {
        return {
          ok: false as const,
          shouldFallback: true,
          errorMessage:
            compactError || `抽取模型请求失败: ${response.status}`,
        }
      }

      throw new AppError(
        compactError ? `抽取模型请求失败: ${response.status} · ${compactError}` : `抽取模型请求失败: ${response.status}`,
        502,
        'EXTRACTION_MODEL_REQUEST_FAILED',
      )
    }

    return {
      ok: true as const,
      response,
    }
  }

  async function readStream(response: Response) {
    const reader = response.body?.getReader()
    if (!reader) {
      throw new AppError('抽取模型未返回流式数据', 502, 'EXTRACTION_MODEL_REQUEST_FAILED')
    }

    const decoder = new TextDecoder()
    let buffer = ''
    let content = ''
    let finishReason: string | null = null
    let sawReasoningContent = false
    let usage: {
      prompt_tokens?: number
      completion_tokens?: number
      total_tokens?: number
    } = {}

    while (true) {
      const { value, done } = await reader.read()
      buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done })

      let lineBreakIndex = buffer.indexOf('\n')
      while (lineBreakIndex >= 0) {
        const rawLine = buffer.slice(0, lineBreakIndex).trim()
        buffer = buffer.slice(lineBreakIndex + 1)

        if (rawLine.startsWith('data:')) {
          const data = rawLine.slice(5).trim()
          if (data === '[DONE]') {
            lineBreakIndex = buffer.indexOf('\n')
            continue
          }

          try {
            const parsed = JSON.parse(data) as {
              usage?: {
                prompt_tokens?: number
                completion_tokens?: number
                total_tokens?: number
              }
              choices?: Array<{
                finish_reason?: string | null
                delta?: {
                  content?: string
                  reasoning_content?: string
                }
                message?: {
                  content?: string
                  reasoning_content?: string
                }
              }>
            }

            if (parsed.usage) {
              usage = parsed.usage
            }

            const choice = parsed.choices?.[0]
            if (choice?.finish_reason) {
              finishReason = choice.finish_reason
            }

            const reasoningPiece = choice?.delta?.reasoning_content ?? choice?.message?.reasoning_content ?? ''
            if (reasoningPiece) {
              sawReasoningContent = true
            }

            const piece = choice?.delta?.content ?? choice?.message?.content ?? ''
            if (piece) {
              content += piece
              await Promise.resolve(input.onText?.(piece))
            }
          } catch {
            // Ignore malformed intermediary chunks.
          }
        }

        lineBreakIndex = buffer.indexOf('\n')
      }

      if (done) {
        break
      }
    }

    return {
      content,
      usage,
      finishReason,
      sawReasoningContent,
    }
  }

  let lastError: AppError | null = null

  for (let attemptIndex = 0; attemptIndex < attemptOptions.length; attemptIndex += 1) {
    const currentAttempt = attemptOptions[attemptIndex] ?? attemptOptions[attemptOptions.length - 1]!
    let currentMaxTokens = Math.max(1, Math.floor(input.maxTokens))

    while (true) {
      const request = await performRequest(currentAttempt, currentMaxTokens)
      if (!request.ok) {
        lastError = new AppError(
          request.errorMessage,
          502,
          'EXTRACTION_MODEL_REQUEST_FAILED',
        )

        if (attemptIndex < attemptOptions.length - 1) {
          await Promise.resolve(
            input.onRetry?.('当前抽取模式未成功，正在切换兼容方式重新整理结果。'),
          )
          break
        }

        throw lastError
      }

      const streamResult = await readStream(request.response)
      const estimatedInputTokens = input.messages.reduce((sum, message) => sum + estimateTokens(message.content), 0)
      const estimatedOutputTokens = estimateTokens(streamResult.content)

      if (!streamResult.content.trim()) {
        if (streamResult.sawReasoningContent && attemptIndex < attemptOptions.length - 1) {
          await Promise.resolve(
            input.onRetry?.('模型刚才只返回了整理过程，正在切换兼容方式重新获取正式结果。'),
          )
          break
        }

        throw new AppError(
          streamResult.sawReasoningContent ? '抽取模型只返回了思考过程，没有返回正式结果。' : '抽取模型返回空结果',
          502,
          'EMPTY_EXTRACTION_OUTPUT',
        )
      }

      try {
        const extraction = parseExtractionPayload(streamResult.content)

        return {
          extraction,
          rawText: streamResult.content,
          usage: {
            inputTokens: streamResult.usage.prompt_tokens ?? estimatedInputTokens,
            outputTokens: streamResult.usage.completion_tokens ?? estimatedOutputTokens,
            totalTokens:
              streamResult.usage.total_tokens ??
              (streamResult.usage.prompt_tokens ?? estimatedInputTokens) +
                (streamResult.usage.completion_tokens ?? estimatedOutputTokens),
          },
        }
      } catch (error) {
        const canRetryWithMoreTokens =
          streamResult.finishReason === 'length' && currentMaxTokens < maxTokensCeiling

        if (canRetryWithMoreTokens) {
          const nextMaxTokens = Math.min(maxTokensCeiling, currentMaxTokens * 2)
          if (nextMaxTokens > currentMaxTokens) {
            currentMaxTokens = nextMaxTokens
            await Promise.resolve(
              input.onRetry?.(`AI 返回内容过长，正在自动补全结果并重试，输出预算已提高到 ${currentMaxTokens}。`),
            )
            continue
          }
        }

        lastError = new AppError(
          error instanceof Error ? error.message : '无法解析抽取模型输出',
          502,
          'EXTRACTION_MODEL_OUTPUT_INVALID',
        )

        if (attemptIndex < attemptOptions.length - 1) {
          await Promise.resolve(
            input.onRetry?.('当前返回内容无法整理成资料，正在切换兼容方式重新整理。'),
          )
          break
        }

        throw lastError
      }
    }
  }

  throw lastError ?? new AppError('抽取模型调用失败', 502, 'EXTRACTION_MODEL_REQUEST_FAILED')
}

function shouldMarkExtractionCredentialAsError(error: unknown) {
  if (!(error instanceof AppError)) {
    return true
  }

  return (
    error.code === 'EXTRACTION_MODEL_REQUEST_FAILED' ||
    error.code === 'AI_CREDENTIAL_NOT_CONFIGURED'
  )
}

function summarizeExtractionPreview(extraction: ExtractionPayload) {
  const lines = []

  if (extraction.characters.length > 0) {
    lines.push(`角色卡：${extraction.characters.slice(0, 6).map((item) => item.name).join('、')}`)
  }

  if (extraction.worldEntries.length > 0) {
    lines.push(`世界书：${extraction.worldEntries.slice(0, 6).map((item) => item.name).join('、')}`)
  }

  if (extraction.events.length > 0) {
    lines.push(`事件库：${extraction.events.slice(0, 4).map((item) => item.title).join('、')}`)
  }

  return lines.join('\n')
}

function limitExtractionToEntityType(extraction: ExtractionPayload, entityType: ExtractionEntityType): ExtractionPayload {
  return {
    characters: entityType === 'character' ? extraction.characters : [],
    worldEntries: entityType === 'world_entry' ? extraction.worldEntries : [],
    events: entityType === 'event' ? extraction.events : [],
  }
}

function buildCompletedJobMap(
  jobs: Array<{
    chapter_id: string
    updated_at: Date
  }>,
) {
  const jobMap = new Map<string, Date>()

  for (const job of jobs) {
    const current = jobMap.get(job.chapter_id)
    if (!current || job.updated_at > current) {
      jobMap.set(job.chapter_id, job.updated_at)
    }
  }

  return jobMap
}

function chapterNeedsExtraction(
  chapter: {
    content: string
    updated_at: Date
    id: string
  },
  completedJobMap: Map<string, Date>,
) {
  const plainContent = htmlToPlainText(chapter.content)
  if (!plainContent.trim()) {
    return {
      shouldExtract: false,
      plainContent,
      reason: 'empty' as const,
    }
  }

  const completedAt = completedJobMap.get(chapter.id)
  if (completedAt && completedAt >= chapter.updated_at) {
    return {
      shouldExtract: false,
      plainContent,
      reason: 'fresh' as const,
    }
  }

  return {
    shouldExtract: true,
    plainContent,
    reason: 'stale' as const,
  }
}

function mapChangesToManualItems(
  changes: ExtractionChangeRow[],
  chapterTitleMap: Map<string, string>,
  jobChapterMap: Map<string, string>,
) {
  return changes.map((change) => ({
    changeId: change.id,
    entityType: change.entity_type,
    changeType: change.change_type,
    title: readExtractionChangeTitle(change),
    summary: readExtractionChangeSummary(change),
    chapterTitle:
      typeof change.proposed_data.sourceChapter === 'string'
        ? chapterTitleMap.get(change.proposed_data.sourceChapter) ?? jobChapterMap.get(change.job_id) ?? '未知章节'
        : jobChapterMap.get(change.job_id) ?? '未知章节',
  }))
}

async function expireStaleActiveExtractionJobs<
  Row extends {
    id: string
    status: 'queued' | 'processing' | 'completed' | 'failed'
    updated_at: Date
  },
>(rows: Row[]) {
  const freshRows: Row[] = []

  for (const row of rows) {
    if (row.status !== 'queued' && row.status !== 'processing') {
      freshRows.push(row)
      continue
    }

    const updatedAt = row.updated_at instanceof Date ? row.updated_at.getTime() : Date.parse(String(row.updated_at))
    const hasLiveTask = Boolean(aiTaskService.getTask(row.id))
    const isStale = !hasLiveTask && Number.isFinite(updatedAt) && Date.now() - updatedAt > STALE_ACTIVE_EXTRACTION_JOB_MS

    if (!isStale) {
      freshRows.push(row)
      continue
    }

    await updateExtractionJob(row.id, {
      status: 'failed',
      error_message: STALE_ACTIVE_EXTRACTION_JOB_MESSAGE,
    })
  }

  return freshRows
}

function buildExtractionMemoryFromChanges(changes: ExtractionChangeRow[]) {
  const characterMap = new Map<string, Record<string, unknown>>()
  const worldMap = new Map<string, Record<string, unknown>>()
  const eventMap = new Map<string, Record<string, unknown>>()

  for (const change of changes) {
    if (change.status === 'rejected') {
      continue
    }

    if (change.entity_type === 'character') {
      const nameKey =
        typeof change.proposed_data.name === 'string'
          ? normalizeEntityKey(change.proposed_data.name)
          : change.entity_id ?? change.id
      if (nameKey && !characterMap.has(nameKey)) {
        characterMap.set(nameKey, change.proposed_data)
      }
      continue
    }

    if (change.entity_type === 'world_entry') {
      const nameKey =
        typeof change.proposed_data.name === 'string'
          ? normalizeEntityKey(change.proposed_data.name)
          : change.entity_id ?? change.id
      if (nameKey && !worldMap.has(nameKey)) {
        worldMap.set(nameKey, change.proposed_data)
      }
      continue
    }

    if (change.entity_type === 'event') {
      const titleKey =
        typeof change.proposed_data.title === 'string'
          ? normalizeEntityKey(change.proposed_data.title)
          : change.entity_id ?? change.id
      const sourceChapterKey =
        typeof change.proposed_data.sourceChapter === 'string'
          ? normalizeEntityKey(change.proposed_data.sourceChapter)
          : ''
      const eventKey = [titleKey, sourceChapterKey].filter(Boolean).join('::') || change.entity_id || change.id
      if (eventKey && !eventMap.has(eventKey)) {
        eventMap.set(eventKey, change.proposed_data)
      }
    }
  }

  return {
    characters: Array.from(characterMap.values()),
    worldEntries: Array.from(worldMap.values()),
    events: Array.from(eventMap.values()),
  }
}

async function collectExtractionLibraryState(novelId: string) {
  const [
    confirmedWorldEntries,
    confirmedCharacters,
    confirmedEvents,
    allWorldEntries,
    allCharacters,
    allEvents,
    pendingChanges,
    allChanges,
  ] =
    await Promise.all([
      listWorldEntriesByNovel(novelId, { confirmed: true }),
      listCharactersByNovel(novelId, true),
      listEventsByNovel(novelId, true),
      listWorldEntriesByNovel(novelId),
      listCharactersByNovel(novelId),
      listEventsByNovel(novelId),
      listPendingExtractionChangesByNovel(novelId),
      listExtractionChangesByNovel(novelId),
    ])
  const extractedMemory = buildExtractionMemoryFromChanges(allChanges)

  return {
    confirmedWorldEntries,
    confirmedCharacters,
    confirmedEvents,
    allWorldEntries,
    allCharacters,
    allEvents,
    pendingChanges,
    extractedMemory,
  }
}

async function persistExtractionPayloadChanges(input: {
  novelId: string
  sourceChapter: string | null
  jobId: string
  triggerType: 'auto_save' | 'manual' | 'generation_accept'
  extraction: ExtractionPayload
  allWorldEntries: Awaited<ReturnType<typeof listWorldEntriesByNovel>>
  allCharacters: Awaited<ReturnType<typeof listCharactersByNovel>>
  allEvents: Awaited<ReturnType<typeof listEventsByNovel>>
  pendingChanges: Awaited<ReturnType<typeof listPendingExtractionChangesByNovel>>
}) {
  const preparedChanges: PreparedExtractionChange[] = []

  for (const candidate of input.extraction.characters) {
    const prepared = prepareCharacterChange({
      candidate,
      existing: findMatchingCharacter(candidate, input.allCharacters),
      sourceChapter: input.sourceChapter,
    })
    if (prepared) {
      preparedChanges.push(prepared)
    }
  }

  for (const candidate of input.extraction.worldEntries) {
    const prepared = prepareWorldEntryChange({
      candidate,
      existing: findMatchingWorldEntry(candidate, input.allWorldEntries),
      sourceChapter: input.sourceChapter,
    })
    if (prepared) {
      preparedChanges.push(prepared)
    }
  }

  for (const candidate of input.extraction.events) {
    const prepared = prepareEventChange({
      candidate,
      existing: findMatchingEvent(candidate, input.allEvents, input.sourceChapter ?? undefined),
      sourceChapter: input.sourceChapter,
    })
    if (prepared) {
      preparedChanges.push(prepared)
    }
  }

  const pendingIndexes = buildPendingIndexes(input.pendingChanges)
  let changesCreated = 0
  let changesSkipped = 0
  let changesAccepted = 0

  for (const change of preparedChanges) {
    if (shouldSkipPreparedChange(change, pendingIndexes)) {
      changesSkipped += 1
      continue
    }

    const createdChange = await createExtractionChange({
      job_id: input.jobId,
      entity_type: change.entityType,
      change_type: change.changeType,
      entity_id: change.entityId,
      proposed_data: change.proposedData,
      status: 'pending',
    })

    if (shouldAutoAcceptWorldEntryChange(input.triggerType, change)) {
      const appliedData = await applyExtractionChangeRecord(input.novelId, createdChange)
      await updateExtractionChange(createdChange.id, {
        status: 'accepted',
        proposed_data: appliedData,
      })
      changesAccepted += 1
    }

    markPreparedChange(change, pendingIndexes)
    changesCreated += 1
  }

  return {
    changesCreated,
    changesSkipped,
    changesAccepted,
  }
}

function readChangeTitle(change: PreparedExtractionChange) {
  const title = change.proposedData.title
  return typeof title === 'string' ? normalizeEntityKey(title) : ''
}

function readChangeKeywords(change: PreparedExtractionChange) {
  const keywords = change.proposedData.keywords
  if (!Array.isArray(keywords)) {
    return []
  }

  return keywords
    .map((value) => (typeof value === 'string' ? normalizeEntityKey(value) : ''))
    .filter(Boolean)
}

function readChangeSourceChapter(change: PreparedExtractionChange) {
  const sourceChapter = change.proposedData.sourceChapter
  return typeof sourceChapter === 'string' ? normalizeEntityKey(sourceChapter) : ''
}

function buildEventIdentityKeys(input: { title?: string; keywords?: unknown; sourceChapter?: unknown }) {
  const titleKey = typeof input.title === 'string' ? normalizeEntityKey(input.title) : ''
  const keywordKeys = Array.isArray(input.keywords)
    ? input.keywords
        .map((value) => (typeof value === 'string' ? normalizeEntityKey(value) : ''))
        .filter(Boolean)
    : []
  const sourceChapterKey = typeof input.sourceChapter === 'string' ? normalizeEntityKey(input.sourceChapter) : ''
  const keys = [titleKey, ...keywordKeys].filter(Boolean)

  if (!sourceChapterKey) {
    return keys
  }

  return keys.map((key) => `${sourceChapterKey}::${key}`)
}

function readChangeName(change: PreparedExtractionChange) {
  const name = change.proposedData.name
  return typeof name === 'string' ? normalizeEntityKey(name) : ''
}

function readChangeAliases(change: PreparedExtractionChange) {
  const aliases = change.proposedData.aliases
  if (!Array.isArray(aliases)) {
    return []
  }

  return aliases
    .map((value) => (typeof value === 'string' ? normalizeEntityKey(value) : ''))
    .filter(Boolean)
}

function buildPendingIndexes(changes: Array<{ entity_type: string; entity_id: string | null; proposed_data: Record<string, unknown> }>) {
  const pendingEntityIds = new Set<string>()
  const pendingCharacterNames = new Set<string>()
  const pendingWorldEntryNames = new Set<string>()
  const pendingEventKeys = new Set<string>()

  for (const change of changes) {
    if (change.entity_id) {
      pendingEntityIds.add(change.entity_id)
    }

    if (change.entity_type === 'character') {
      const keys = [
        typeof change.proposed_data.name === 'string' ? normalizeEntityKey(change.proposed_data.name) : '',
        ...(Array.isArray(change.proposed_data.aliases)
          ? change.proposed_data.aliases
              .map((value) => (typeof value === 'string' ? normalizeEntityKey(value) : ''))
              .filter(Boolean)
          : []),
      ]
      for (const key of keys) {
        if (key) {
          pendingCharacterNames.add(key)
        }
      }
    }

    if (change.entity_type === 'world_entry') {
      const keys = [
        typeof change.proposed_data.name === 'string' ? normalizeEntityKey(change.proposed_data.name) : '',
        ...(Array.isArray(change.proposed_data.keywords)
          ? change.proposed_data.keywords
              .map((value) => (typeof value === 'string' ? normalizeEntityKey(value) : ''))
              .filter(Boolean)
          : []),
      ]
      for (const key of keys) {
        if (key) {
          pendingWorldEntryNames.add(key)
        }
      }
    }

    if (change.entity_type === 'event') {
      const keys = buildEventIdentityKeys({
        title: typeof change.proposed_data.title === 'string' ? change.proposed_data.title : undefined,
        keywords: change.proposed_data.keywords,
        sourceChapter: change.proposed_data.sourceChapter,
      })
      for (const key of keys) {
        if (key) {
          pendingEventKeys.add(key)
        }
      }
    }
  }

  return {
    pendingEntityIds,
    pendingCharacterNames,
    pendingWorldEntryNames,
    pendingEventKeys,
  }
}

function shouldSkipPreparedChange(
  change: PreparedExtractionChange,
  indexes: ReturnType<typeof buildPendingIndexes>,
) {
  if (change.entityId) {
    return indexes.pendingEntityIds.has(change.entityId)
  }

  if (change.entityType === 'character') {
    const keys = [readChangeName(change), ...readChangeAliases(change)]
    return keys.some((key) => key && indexes.pendingCharacterNames.has(key))
  }

  if (change.entityType === 'world_entry') {
    const keys = [readChangeName(change), ...readChangeKeywords(change)]
    return keys.some((key) => key && indexes.pendingWorldEntryNames.has(key))
  }

  if (change.entityType === 'event') {
    const keys = buildEventIdentityKeys({
      title: readChangeTitle(change),
      keywords: readChangeKeywords(change),
      sourceChapter: readChangeSourceChapter(change),
    })
    return keys.some((key) => key && indexes.pendingEventKeys.has(key))
  }

  return false
}

function markPreparedChange(
  change: PreparedExtractionChange,
  indexes: ReturnType<typeof buildPendingIndexes>,
) {
  if (change.entityId) {
    indexes.pendingEntityIds.add(change.entityId)
    return
  }

  if (change.entityType === 'character') {
    for (const key of [readChangeName(change), ...readChangeAliases(change)]) {
      if (key) indexes.pendingCharacterNames.add(key)
    }
    return
  }

  if (change.entityType === 'world_entry') {
    for (const key of [readChangeName(change), ...readChangeKeywords(change)]) {
      if (key) indexes.pendingWorldEntryNames.add(key)
    }
    return
  }

  if (change.entityType === 'event') {
    for (const key of buildEventIdentityKeys({
      title: readChangeTitle(change),
      keywords: readChangeKeywords(change),
      sourceChapter: readChangeSourceChapter(change),
    })) {
      if (key) indexes.pendingEventKeys.add(key)
    }
  }
}

function readExtractionChangeTitle(change: { entity_type: string; proposed_data: Record<string, unknown> }) {
  if (change.entity_type === 'event') {
    return typeof change.proposed_data.title === 'string' ? change.proposed_data.title : '未命名条目'
  }

  return typeof change.proposed_data.name === 'string' ? change.proposed_data.name : '未命名条目'
}

function readExtractionChangeSummary(change: { entity_type: string; proposed_data: Record<string, unknown> }) {
  if (change.entity_type === 'event') {
    return clipText(typeof change.proposed_data.summary === 'string' ? change.proposed_data.summary : '', 120)
  }

  if (change.entity_type === 'character') {
    return clipText(typeof change.proposed_data.description === 'string' ? change.proposed_data.description : '', 120)
  }

  return clipText(typeof change.proposed_data.content === 'string' ? change.proposed_data.content : '', 120)
}

function shouldAutoAcceptWorldEntryChange(
  triggerType: 'auto_save' | 'manual' | 'generation_accept',
  change: PreparedExtractionChange,
) {
  return triggerType !== 'manual' && change.entityType === 'world_entry' && change.changeType !== 'conflict'
}

async function applyExtractionChangeRecord(
  novelId: string,
  change: Pick<ExtractionChangeRow, 'entity_type' | 'entity_id' | 'proposed_data'>,
  overrides?: Record<string, unknown>,
) {
  const proposed = { ...change.proposed_data, ...overrides }

  if (change.entity_type === 'world_entry') {
    if (change.entity_id) {
      const existing = await findWorldEntryById(change.entity_id)
      if (existing) {
        await updateWorldEntry(change.entity_id, toWorldEntryUpdatePatch(proposed))
      }
    } else {
      await createWorldEntry(toWorldEntryCreateInput(novelId, proposed))
    }
  }

  if (change.entity_type === 'character') {
    if (change.entity_id) {
      const existing = await findCharacterById(change.entity_id)
      if (existing) {
        await updateCharacter(change.entity_id, toLockedCharacterUpdatePatch(existing, proposed))
      }
    } else {
      await createCharacter(toCharacterCreateInput(novelId, proposed))
    }
  }

  if (change.entity_type === 'event') {
    if (change.entity_id) {
      const existing = await findEventById(change.entity_id)
      if (existing) {
        await updateEvent(change.entity_id, toEventUpdatePatch(proposed))
      }
    } else {
      await createEvent(toEventCreateInput(novelId, proposed))
    }
  }

  return proposed
}

function registerExtractionTask(input: {
  id: string
  userId: string
  novelId: string
  novelTitle: string
  chapterId: string
  chapterTitle: string
  triggerType: 'auto_save' | 'manual' | 'generation_accept'
}) {
  aiTaskService.registerExtractionTask({
    id: input.id,
    userId: input.userId,
    novelId: input.novelId,
    novelTitle: input.novelTitle,
    chapterId: input.chapterId,
    chapterTitle: input.chapterTitle,
    triggerType: input.triggerType,
    status: 'queued',
  })
}

async function processExtractionJob(jobId: string) {
  const job = await findExtractionJobById(jobId)
  if (!job) {
    return
  }

  await updateExtractionJob(job.id, {
    status: 'processing',
    error_message: null,
  })
  aiTaskService.setExtractionStage(job.id, {
    status: 'processing',
    stageLabel: '准备章节内容',
    detailText: '正在读取章节正文和已确认资料，准备交给 AI 处理。',
  })

  try {
    const chapter = await chapterService.getById(job.chapter_id)
    const novel = await findNovelById(job.novel_id)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    const chapterContent = htmlToPlainText(chapter.content)

    if (!chapterContent.trim()) {
      aiTaskService.setExtractionStage(job.id, {
        stageLabel: '正文为空',
        detailText: '这一章还没有正文内容，暂时没有可抽取的资料。',
      })
      await updateExtractionJob(job.id, {
        status: 'completed',
        result: {
          characters: [],
          worldEntries: [],
          events: [],
          changesCreated: 0,
          changesSkipped: 0,
          source: 'empty-content',
        },
        tokens_used: 0,
      })
      aiTaskService.completeExtractionTask(job.id, '这一章正文为空，本次没有生成新的角色卡、世界书或事件库内容。')
      return
    }

    const {
      confirmedWorldEntries,
      confirmedCharacters,
      confirmedEvents,
      allWorldEntries,
      allCharacters,
      allEvents,
      pendingChanges,
      extractedMemory,
    } = await collectExtractionLibraryState(novel.id)

    const credential = await platformKeyService.resolveCredential(novel.user_id)
    const extractionStartedAt = performance.now()
    let extraction: ExtractionPayload
    let usage = {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      durationMs: 0,
      model: credential.source === 'mock' ? 'mock-extraction' : credential.model,
      apiKeySource: credential.source,
      platformKeyId: credential.platformKeyId,
    }

    let extractionQuota: Awaited<ReturnType<typeof usageService.assertWithinDailyLimit>> | undefined

    try {
      if (credential.source === 'mock') {
        extraction = buildMockExtraction(chapterContent)
        aiTaskService.setExtractionStage(job.id, {
          stageLabel: '模拟结果',
          detailText: '当前环境没有启用真实模型，本次只生成了占位抽取结果。',
        })
        aiTaskService.appendExtractionPreview(job.id, summarizeExtractionPreview(extraction) || '当前没有可展示的抽取内容。')
      } else {
        const messages = buildExtractionMessages({
          novelTitle: novel.title,
          novelDescription: novel.description,
          chapterTitle: chapter.title,
          plotDirective: chapter.plot_directive,
          chapterContent,
          characters: confirmedCharacters,
          worldEntries: confirmedWorldEntries,
          events: confirmedEvents,
          extractedCharacters: extractedMemory.characters,
          extractedWorldEntries: extractedMemory.worldEntries,
          extractedEvents: extractedMemory.events,
        })
        const estimatedInputTokens = messages.reduce((sum, message) => sum + estimateTokens(message.content), 0)
        extractionQuota = await usageService.assertWithinDailyLimit({
          userId: novel.user_id,
          actionType: 'extraction',
          estimatedInputTokens,
          requestedMaxTokens: SINGLE_CHAPTER_MAX_OUTPUT_TOKENS,
        })
        aiTaskService.setExtractionStage(job.id, {
          stageLabel: '调用模型中',
          detailText: 'AI 正在返回抽取内容，稍后会继续整理成角色卡、世界书和事件库。',
        })
        const result = await requestExtractionFromModel({
          apiBase: credential.apiBase,
          apiKey: credential.apiKey,
          model: credential.model,
          messages,
          maxTokens: Math.min(SINGLE_CHAPTER_INITIAL_OUTPUT_TOKENS, extractionQuota.allowedOutputTokens),
          maxTokensCeiling: extractionQuota.allowedOutputTokens,
          onText(text) {
            aiTaskService.appendExtractionPreview(job.id, text)
          },
          onRetry(detailText) {
            aiTaskService.setExtractionStage(job.id, {
              stageLabel: '继续整理中',
              detailText,
            })
          },
        })
        extraction = result.extraction
        if (!aiTaskService.getTask(job.id)?.previewText.trim()) {
          aiTaskService.appendExtractionPreview(job.id, result.rawText)
        }
        usage = {
          ...usage,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          totalTokens: result.usage.totalTokens,
        }
      }
    } catch (error) {
      if (credential.platformKeyId && shouldMarkExtractionCredentialAsError(error)) {
        await platformKeyService.markError(
          credential.platformKeyId,
          error instanceof Error ? error.message : '抽取模型调用失败',
        )
      }
      throw error
    }

    usage.durationMs = Math.round(performance.now() - extractionStartedAt)
    aiTaskService.setExtractionStage(job.id, {
      stageLabel: '整理结果中',
      detailText: '正在去重、匹配旧资料，并生成待审核的抽取条目。',
    })

    const { changesCreated, changesSkipped, changesAccepted } = await persistExtractionPayloadChanges({
      novelId: novel.id,
      sourceChapter: chapter.id,
      jobId: job.id,
      triggerType: job.trigger_type,
      extraction,
      allWorldEntries,
      allCharacters,
      allEvents,
      pendingChanges,
    })

    if (usage.totalTokens > 0) {
      await platformKeyService.markUsage(credential.platformKeyId, usage.totalTokens)
      await usageService.log({
        userId: novel.user_id,
        novelId: novel.id,
        chapterId: chapter.id,
        actionType: 'extraction',
        model: usage.model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.totalTokens,
        apiKeySource: usage.apiKeySource,
        platformKeyId: usage.platformKeyId,
        durationMs: usage.durationMs,
      })
    }
    if (extractionQuota) {
      await usageService.releaseQuotaLock(extractionQuota._lockKey)
    }

    await updateExtractionJob(job.id, {
      status: 'completed',
      result: {
        characters: extraction.characters,
        worldEntries: extraction.worldEntries,
        events: extraction.events,
        changesCreated,
        changesAccepted,
        changesSkipped,
        model: usage.model,
        apiKeySource: usage.apiKeySource,
      },
      tokens_used: usage.totalTokens,
    })
    aiTaskService.appendExtractionPreview(job.id, summarizeExtractionPreview(extraction))
    aiTaskService.completeExtractionTask(
      job.id,
      changesAccepted > 0
        ? `已自动更新 ${changesAccepted} 条世界书内容，另外整理出 ${changesCreated - changesAccepted} 条待审核内容，跳过 ${changesSkipped} 条重复或无效结果。`
        : `已整理出 ${changesCreated} 条待审核内容，跳过 ${changesSkipped} 条重复或无效结果。`,
    )
  } catch (error) {
    await updateExtractionJob(job.id, {
      status: 'failed',
      error_message: error instanceof Error ? error.message : '抽取失败',
    })
    aiTaskService.failExtractionTask(job.id, error instanceof Error ? error.message : '抽取失败')
  }
}

await registerExtractionProcessor(async ({ jobId }) => {
  await processExtractionJob(jobId)
})

export const extractionService = {
  async trigger(userId: string, novelId: string, chapterId: string, triggerType: 'auto_save' | 'manual' | 'generation_accept') {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    const chapter = await chapterService.getById(chapterId)
    if (chapter.novel_id !== novelId) {
      throw new AppError('章节不属于当前小说', 400, 'CHAPTER_NOVEL_MISMATCH')
    }

    const activeJob = await findActiveExtractionJobByChapter(chapterId)
    if (activeJob) {
      return toExtractionJobDto(activeJob)
    }

    const latestCompletedJob = await findLatestCompletedExtractionJobByChapter(chapterId)
    if (latestCompletedJob && latestCompletedJob.updated_at >= chapter.updated_at) {
      return toExtractionJobDto(latestCompletedJob)
    }

    const job = await createExtractionJob({
      novel_id: novelId,
      chapter_id: chapterId,
      trigger_type: triggerType,
    })

    registerExtractionTask({
      id: job.id,
      userId,
      novelId,
      novelTitle: novel.title,
      chapterId,
      chapterTitle: chapter.title,
      triggerType,
    })

    await enqueueExtraction({ jobId: job.id })
    return toExtractionJobDto(job)
  },

  async runManual(userId: string, novelId: string, entityType: ExtractionEntityType) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    const chapters = await listChaptersByNovel(novelId)
    const completedJobs = await listCompletedExtractionJobsByNovel(novelId)
    const completedJobMap = buildCompletedJobMap(completedJobs)
    const chapterTitleMap = new Map(chapters.map((chapter) => [chapter.id, chapter.title]))
    const targetChapters: Array<{
      id: string
      title: string
      plotDirective: string
      plainContent: string
    }> = []
    let skippedChapters = 0
    let reusedChapters = 0

    for (const chapter of chapters) {
      const extractionState = chapterNeedsExtraction(chapter, completedJobMap)
      if (extractionState.reason === 'empty') {
        skippedChapters += 1
        continue
      }
      if (!extractionState.shouldExtract) {
        reusedChapters += 1
        continue
      }

      targetChapters.push({
        id: chapter.id,
        title: chapter.title,
        plotDirective: chapter.plot_directive,
        plainContent: extractionState.plainContent,
      })
    }

    if (targetChapters.length === 0) {
      const existingPendingChanges = (await listExtractionChangesByNovel(novelId)).filter(
        (change) => change.entity_type === entityType && change.status === 'pending',
      )

      return {
        entityType,
        processedChapters: 0,
        skippedChapters,
        reusedChapters,
        failedChapters: [],
        totalChanges: existingPendingChanges.length,
        pendingChanges: existingPendingChanges.length,
        acceptedChanges: 0,
        items: mapChangesToManualItems(existingPendingChanges, chapterTitleMap, new Map()),
      }
    }

    const representativeChapter = targetChapters[targetChapters.length - 1] ?? {
      id: chapters[chapters.length - 1]!.id,
      title: '整本增量整理',
      plotDirective: '',
      plainContent: '',
    }
    const job = await createExtractionJob({
      novel_id: novelId,
      chapter_id: representativeChapter.id,
      trigger_type: 'manual',
    })
    const jobChapterMap = new Map([[job.id, '整本增量整理']])

    registerExtractionTask({
      id: job.id,
      userId,
      novelId,
      novelTitle: novel.title,
      chapterId: representativeChapter.id,
      chapterTitle: '整本增量整理',
      triggerType: 'manual',
    })
    aiTaskService.setExtractionStage(job.id, {
      status: 'processing',
      stageLabel: '准备整本内容',
      detailText: `正在整理 ${targetChapters.length} 个新增或已修改章节，并结合现有资料做增量抽取。`,
    })

    try {
      const {
        confirmedWorldEntries,
        confirmedCharacters,
        confirmedEvents,
        allWorldEntries,
        allCharacters,
        allEvents,
        pendingChanges,
        extractedMemory,
      } = await collectExtractionLibraryState(novel.id)
      const credential = await platformKeyService.resolveCredential(novel.user_id)
      const extractionStartedAt = performance.now()
      let extraction: ExtractionPayload
      let usage = {
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        durationMs: 0,
        model: credential.source === 'mock' ? 'mock-extraction' : credential.model,
        apiKeySource: credential.source,
        platformKeyId: credential.platformKeyId,
      }

      let extractionQuota: Awaited<ReturnType<typeof usageService.assertWithinDailyLimit>> | undefined

      try {
        if (credential.source === 'mock') {
          extraction = limitExtractionToEntityType(
            buildMockExtraction(targetChapters.map((chapter) => chapter.plainContent).join('\n\n')),
            entityType,
          )
          aiTaskService.setExtractionStage(job.id, {
            stageLabel: '模拟结果',
            detailText: '当前环境没有启用真实模型，本次只生成了占位抽取结果。',
          })
          aiTaskService.appendExtractionPreview(job.id, summarizeExtractionPreview(extraction) || '当前没有可展示的抽取内容。')
        } else {
          const messages = buildExtractionMessages({
            novelTitle: novel.title,
            novelDescription: novel.description,
            chapterTitle: '整本增量整理',
            plotDirective: '请只根据新增或已修改章节，并结合当前已有资料做增量更新。',
            chapters: targetChapters.map((chapter) => ({
              title: chapter.title,
              plotDirective: chapter.plotDirective,
              content: chapter.plainContent,
            })),
            characters: confirmedCharacters,
            worldEntries: confirmedWorldEntries,
            events: confirmedEvents,
            extractedCharacters: extractedMemory.characters,
            extractedWorldEntries: extractedMemory.worldEntries,
            extractedEvents: extractedMemory.events,
            targetEntityType: entityType,
            maxContentLength: MANUAL_BOOK_MAX_CONTENT_LENGTH,
          })
          const estimatedInputTokens = messages.reduce((sum, message) => sum + estimateTokens(message.content), 0)
          extractionQuota = await usageService.assertWithinDailyLimit({
            userId: novel.user_id,
            actionType: 'extraction',
            estimatedInputTokens,
            requestedMaxTokens: MANUAL_BOOK_MAX_OUTPUT_TOKENS[entityType],
          })
          aiTaskService.setExtractionStage(job.id, {
            stageLabel: '调用模型中',
            detailText: 'AI 正在根据整本新增章节和已有资料整理本次抽取结果。',
          })
          const result = await requestExtractionFromModel({
            apiBase: credential.apiBase,
            apiKey: credential.apiKey,
            model: credential.model,
            messages,
            maxTokens: Math.min(MANUAL_BOOK_INITIAL_OUTPUT_TOKENS[entityType], extractionQuota.allowedOutputTokens),
            maxTokensCeiling: extractionQuota.allowedOutputTokens,
            onText(text) {
              aiTaskService.appendExtractionPreview(job.id, text)
            },
            onRetry(detailText) {
              aiTaskService.setExtractionStage(job.id, {
                stageLabel: '继续整理中',
                detailText,
              })
            },
          })
          extraction = limitExtractionToEntityType(result.extraction, entityType)
          if (!aiTaskService.getTask(job.id)?.previewText.trim()) {
            aiTaskService.appendExtractionPreview(job.id, result.rawText)
          }
          usage = {
            ...usage,
            inputTokens: result.usage.inputTokens,
            outputTokens: result.usage.outputTokens,
            totalTokens: result.usage.totalTokens,
          }
        }

        usage.durationMs = Math.round(performance.now() - extractionStartedAt)
        aiTaskService.setExtractionStage(job.id, {
          stageLabel: '整理结果中',
          detailText: '正在去重、匹配旧资料，并生成本次待确认的更新内容。',
        })

        const { changesCreated, changesSkipped, changesAccepted } = await persistExtractionPayloadChanges({
          novelId: novel.id,
          sourceChapter: null,
          jobId: job.id,
          triggerType: 'manual',
          extraction,
          allWorldEntries,
          allCharacters,
          allEvents,
          pendingChanges,
        })

        if (usage.totalTokens > 0) {
          await platformKeyService.markUsage(credential.platformKeyId, usage.totalTokens)
          await usageService.log({
            userId: novel.user_id,
            novelId: novel.id,
            chapterId: representativeChapter.id,
            actionType: 'extraction',
            model: usage.model,
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            totalTokens: usage.totalTokens,
            apiKeySource: usage.apiKeySource,
            platformKeyId: usage.platformKeyId,
            durationMs: usage.durationMs,
          })
        }
        if (extractionQuota) {
          await usageService.releaseQuotaLock(extractionQuota._lockKey)
        }

        await updateExtractionJob(job.id, {
          status: 'completed',
          result: {
            characters: extraction.characters,
            worldEntries: extraction.worldEntries,
            events: extraction.events,
            changesCreated,
            changesAccepted,
            changesSkipped,
            processedChapters: targetChapters.length,
            reusedChapters,
            skippedChapters,
            model: usage.model,
            apiKeySource: usage.apiKeySource,
          },
          tokens_used: usage.totalTokens,
        })
        aiTaskService.appendExtractionPreview(job.id, summarizeExtractionPreview(extraction))
        aiTaskService.completeExtractionTask(
          job.id,
          changesCreated > 0
            ? `本次整理了 ${targetChapters.length} 个章节，生成 ${changesCreated} 条变化，跳过 ${changesSkipped} 条重复内容。`
            : `本次整理了 ${targetChapters.length} 个章节，但没有发现新的可更新内容。`,
        )

        const changes = (await listExtractionChangesByJobIds([job.id])).filter((change) => change.entity_type === entityType)
        const pendingChangesForEntity = (await listExtractionChangesByNovel(novelId)).filter(
          (change) => change.entity_type === entityType && change.status === 'pending',
        )
        const acceptedChanges = changes.filter((change) => change.status === 'accepted')
        const visibleChanges = Array.from(
          new Map(
            [...changes, ...pendingChangesForEntity].map((change) => [change.id, change]),
          ).values(),
        )

        return {
          entityType,
          processedChapters: targetChapters.length,
          skippedChapters,
          reusedChapters,
          failedChapters: [],
          totalChanges: visibleChanges.length,
          pendingChanges: pendingChangesForEntity.length,
          acceptedChanges: acceptedChanges.length,
          items: mapChangesToManualItems(visibleChanges, chapterTitleMap, jobChapterMap),
        }
      } catch (error) {
        if (credential.platformKeyId && shouldMarkExtractionCredentialAsError(error)) {
          await platformKeyService.markError(
            credential.platformKeyId,
            error instanceof Error ? error.message : '抽取模型调用失败',
          )
        }
        throw error
      }
    } catch (error) {
      await updateExtractionJob(job.id, {
        status: 'failed',
        error_message: error instanceof Error ? error.message : '抽取失败',
      })
      aiTaskService.failExtractionTask(job.id, error instanceof Error ? error.message : '抽取失败')
      throw error
    }
  },

  async listJobs(userId: string, novelId: string) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }
    const rows = await expireStaleActiveExtractionJobs(await listExtractionJobsByNovel(novelId))
    return rows.map(toExtractionJobDto)
  },

  async listActiveJobs(userId: string) {
    const rows = await expireStaleActiveExtractionJobs(await listActiveExtractionJobsByUser(userId))
    const taskMap = new Map(aiTaskService.listActiveTasksForUser(userId).map((item) => [item.id, item]))

    return rows.map((row) => {
      const dto = toExtractionJobDto(row)
      const task = taskMap.get(row.id)

      return {
        id: row.id,
        kind: 'extraction' as const,
        novelId: row.novel_id,
        novelTitle: row.novel_title,
        chapterId: row.chapter_id,
        chapterTitle: row.chapter_title,
        status: row.status,
        triggerType: row.trigger_type,
        errorMessage: row.error_message,
        stageLabel: task?.stageLabel ?? (row.status === 'queued' ? '排队中' : '处理中'),
        detailText:
          task?.detailText ??
          (row.status === 'queued' ? '任务已经提交到后台，正在等待开始处理。' : 'AI 正在后台整理角色卡、世界书和事件库。'),
        previewText: task?.previewText ?? '',
        progressEntries: task?.progressEntries ?? [],
        createdAt: dto.createdAt,
        updatedAt: dto.updatedAt,
      }
    })
  },

  async listChanges(userId: string, novelId: string) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }
    const rows = await listExtractionChangesByNovel(novelId)
    return rows.map(toExtractionChangeDto)
  },

  async accept(userId: string, novelId: string, changeId: string, overrides?: Record<string, unknown>) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    const change = await findChangeByIdInNovel(changeId, novelId)
    if (!change) {
      throw new AppError('抽取变更不存在', 404, 'EXTRACTION_CHANGE_NOT_FOUND')
    }

    const proposed = await applyExtractionChangeRecord(novelId, change, overrides)

    const updated = await updateExtractionChange(changeId, {
      status: overrides ? 'modified' : 'accepted',
      proposed_data: proposed,
    })

    if (!updated) {
      throw new AppError('更新抽取变更失败', 500, 'EXTRACTION_CHANGE_UPDATE_FAILED')
    }

    return toExtractionChangeDto(updated)
  },

  async reject(userId: string, novelId: string, changeId: string) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }
    const change = await findChangeByIdInNovel(changeId, novelId)
    if (!change) {
      throw new AppError('抽取变更不存在', 404, 'EXTRACTION_CHANGE_NOT_FOUND')
    }
    const updated = await updateExtractionChange(changeId, { status: 'rejected' })
    if (!updated) {
      throw new AppError('抽取变更不存在', 404, 'EXTRACTION_CHANGE_NOT_FOUND')
    }
    return toExtractionChangeDto(updated)
  },

  async batchUpdate(
    userId: string,
    novelId: string,
    changeIds: string[],
    mode: 'accept' | 'reject',
  ) {
    const results: Array<{ changeId: string; success: boolean; error?: string }> = []
    for (const changeId of changeIds) {
      try {
        if (mode === 'accept') {
          await this.accept(userId, novelId, changeId)
        } else {
          await this.reject(userId, novelId, changeId)
        }
        results.push({ changeId, success: true })
      } catch (error) {
        results.push({
          changeId,
          success: false,
          error: error instanceof Error ? error.message : '未知错误',
        })
      }
    }
    return results
  },
}
