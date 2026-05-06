import { performance } from 'node:perf_hooks'

import {
  createChapterMessage,
  createSnapshot,
  getNextMessageOrder,
  listChaptersByNovel,
  updateChapter,
} from '../models/chapter-model.js'
import { listCharactersByNovel, listEventsByNovel, listWorldEntriesByNovel } from '../models/library-model.js'
import { findNovelByIdForUser } from '../models/novel-model.js'
import { assemblePrompt } from '../engines/prompt-assembler.js'
import { sanitizeGeneratedOutput } from '../engines/regex-engine.js'
import { applyNativePromptCompatibility, applyNativeStopRules, collectNativeStopRules } from '../engines/tavern-helper-native.js'
import { createTavernHelperRuntime } from '../engines/tavern-helper-runtime.js'
import type { AiGenerationRequest, AiStreamDonePayload, AiTokenPayload, RegexScript } from '../types/domain.js'
import { AppError } from '../utils/errors.js'
import { countChineseWords, estimateTokens, htmlToPlainText, plainTextToHtml } from '../utils/text.js'
import { chapterService } from './chapter-service.js'
import { platformKeyService } from './platform-key-service.js'
import { presetService } from './preset-service.js'
import { usageService } from './usage-service.js'

interface StreamUsagePayload {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
  prompt_cache_hit_tokens?: number
  prompt_cache_miss_tokens?: number
  prompt_tokens_details?: {
    cached_tokens?: number
  }
}

function buildTokenDiff(previousText: string, nextText: string): AiTokenPayload | null {
  if (nextText === previousText) {
    return null
  }

  if (nextText.startsWith(previousText)) {
    return {
      mode: 'append',
      text: nextText.slice(previousText.length),
    }
  }

  return {
    mode: 'replace',
    text: nextText,
  }
}

export function finalizeVisibleOutputText(
  text: string,
  scripts: RegexScript[],
  nativeStopRules: ReturnType<typeof collectNativeStopRules>,
) {
  return applyNativeStopRules(sanitizeGeneratedOutput(text, scripts), nativeStopRules)
}

function readUsageNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

export function resolveAiUsage(input: {
  rawUsage?: StreamUsagePayload | null
  estimatedInputTokens: number
  estimatedOutputTokens: number
  durationMs: number
  model: string
  apiKeySource: AiStreamDonePayload['usage']['apiKeySource']
  platformKeyId: string | null
}) {
  const promptTokens = readUsageNumber(input.rawUsage?.prompt_tokens)
  const completionTokens = readUsageNumber(input.rawUsage?.completion_tokens)
  const totalTokens = readUsageNumber(input.rawUsage?.total_tokens)
  const cacheHitTokens =
    readUsageNumber(input.rawUsage?.prompt_cache_hit_tokens) ??
    readUsageNumber(input.rawUsage?.prompt_tokens_details?.cached_tokens)
  const cacheMissTokens =
    readUsageNumber(input.rawUsage?.prompt_cache_miss_tokens) ??
    (() => {
      const basePromptTokens = promptTokens ?? input.estimatedInputTokens
      if (cacheHitTokens == null || basePromptTokens < cacheHitTokens) {
        return null
      }
      return basePromptTokens - cacheHitTokens
    })()

  return {
    inputTokens: promptTokens ?? input.estimatedInputTokens,
    outputTokens: completionTokens ?? input.estimatedOutputTokens,
    totalTokens: totalTokens ?? (promptTokens ?? input.estimatedInputTokens) + (completionTokens ?? input.estimatedOutputTokens),
    durationMs: input.durationMs,
    model: input.model,
    apiKeySource: input.apiKeySource,
    platformKeyId: input.platformKeyId,
    ...(cacheHitTokens != null ? { cacheHitTokens } : {}),
    ...(cacheMissTokens != null ? { cacheMissTokens } : {}),
  } satisfies AiStreamDonePayload['usage']
}

async function* streamOpenAiCompatible(input: {
  apiBase: string
  apiKey: string
  model: string
  requestBody: Record<string, unknown>
  signal: AbortSignal
  onUsage?: (usage: StreamUsagePayload) => void
}) {
  const response = await fetch(`${input.apiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify(input.requestBody),
    signal: input.signal,
  })

  if (!response.ok || !response.body) {
    const errorText = await response.text().catch(() => '')
    const compactError = errorText.replace(/\s+/g, ' ').trim()
    if (response.status === 400) {
      throw new AppError(
        compactError ? `模型请求失败: ${response.status} · ${compactError}` : `模型请求失败: ${response.status}`,
        400,
        'MODEL_REQUEST_BAD_REQUEST',
      )
    }
    throw new AppError(
      compactError ? `模型请求失败: ${response.status} · ${compactError}` : `模型请求失败: ${response.status}`,
      502,
      'MODEL_REQUEST_FAILED',
    )
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let usage: StreamUsagePayload | null = null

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
          return usage
        }

        try {
          const parsed = JSON.parse(data) as {
            usage?: StreamUsagePayload
            choices?: Array<{
              delta?: {
                content?: string
                reasoning_content?: string
                reasoning?: string
              }
              message?: {
                content?: string
              }
            }>
          }

          if (parsed.usage) {
            usage = parsed.usage
            input.onUsage?.(parsed.usage)
          }

          const choice = parsed.choices?.[0]
          const text = choice?.delta?.content ?? choice?.message?.content ?? ''
          const reasoning = choice?.delta?.reasoning_content ?? choice?.delta?.reasoning ?? ''
          if (text || reasoning) {
            yield {
              text,
              reasoning,
            }
          }
        } catch {
          // Ignore malformed intermediary chunks.
        }
      }

      lineBreakIndex = buffer.indexOf('\n')
    }

    if (done) {
      return usage
    }
  }
}

export function buildStreamingRequestBody(input: {
  model: string
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  boundedModelParams: Record<string, unknown>
  disableThinking: boolean
}) {
  return {
    model: input.model,
    messages: input.messages,
    stream: true,
    temperature: input.boundedModelParams.temperature ?? 0.8,
    top_p: input.boundedModelParams.topP ?? 1,
    frequency_penalty: input.boundedModelParams.frequencyPenalty ?? 0,
    presence_penalty: input.boundedModelParams.presencePenalty ?? 0,
    max_tokens: input.boundedModelParams.maxTokens ?? 2048,
    stop:
      Array.isArray(input.boundedModelParams.stopStrings) && input.boundedModelParams.stopStrings.length > 0
        ? input.boundedModelParams.stopStrings
        : undefined,
    seed:
      typeof input.boundedModelParams.seed === 'number' &&
      Number.isInteger(input.boundedModelParams.seed) &&
      input.boundedModelParams.seed >= 0
        ? input.boundedModelParams.seed
        : undefined,
    ...(input.disableThinking
      ? {
          thinking: {
            type: 'disabled',
          },
        }
      : {}),
    stream_options: {
      include_usage: true,
    },
  } satisfies Record<string, unknown>
}

function replaceSelection(fullContent: string, selection: string, replacement: string) {
  if (!selection.trim()) {
    return `${fullContent}\n${replacement}`.trim()
  }

  const firstIndex = fullContent.indexOf(selection)
  if (firstIndex === -1) {
    return `${fullContent}\n${replacement}`.trim()
  }

  return `${fullContent.slice(0, firstIndex)}${replacement}${fullContent.slice(firstIndex + selection.length)}`
}

function isSelectionAction(action: AiGenerationRequest['action']) {
  return action === 'rewrite_selection' || action === 'expand_selection' || action === 'polish_selection'
}

function shouldMarkCredentialAsError(error: unknown) {
  if (!(error instanceof AppError)) {
    return true
  }

  return error.code === 'MODEL_REQUEST_FAILED' || error.code === 'AI_CREDENTIAL_NOT_CONFIGURED'
}

export const aiProviderService = {
  async streamAction(
    userId: string,
    authorName: string,
    input: AiGenerationRequest & { currentContent?: string; currentContentHtml?: string },
    signal: AbortSignal,
    callbacks: {
      onToken: (payload: AiTokenPayload) => Promise<void> | void
      onDone: (payload: AiStreamDonePayload) => Promise<void> | void
    },
  ) {
    const novel = await findNovelByIdForUser(input.novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    const chapter = await chapterService.getById(input.chapterId)
    if (chapter.novel_id !== input.novelId) {
      throw new AppError('章节不属于该小说', 400, 'CHAPTER_NOVEL_MISMATCH')
    }

    const [chapters, worldEntries, characters, events, presetDto] = await Promise.all([
      listChaptersByNovel(novel.id),
      listWorldEntriesByNovel(novel.id, { confirmed: true }),
      listCharactersByNovel(novel.id, true),
      listEventsByNovel(novel.id, true),
      novel.preset_id
        ? presetService.get(userId, novel.preset_id).catch(() => null)
        : Promise.resolve(null),
    ])

    const previousChapters = chapters
      .filter((item) => item.order_index < chapter.order_index)
      .map((item) => ({
        id: item.id,
        novelId: item.novel_id,
        orderIndex: item.order_index,
        title: item.title,
        content: htmlToPlainText(item.content),
        plotDirective: item.plot_directive,
        wordCount: item.word_count,
        status: item.status,
        generationLog: item.generation_log,
        createdAt: item.created_at.toISOString(),
        updatedAt: item.updated_at.toISOString(),
      }))

    const chapterPlainContent = htmlToPlainText(chapter.content)
    const currentPlainContent = htmlToPlainText(input.currentContent ?? chapter.content)
    const currentRichContent = input.currentContentHtml ?? chapter.content

    const prompt = assemblePrompt({
      context: {
        novel: {
          id: novel.id,
          userId: novel.user_id,
          title: novel.title,
          description: novel.description,
          styleGuide: novel.style_guide,
          presetId: novel.preset_id,
          wordCountTarget: novel.word_count_target,
          status: novel.status,
          characterTemplate: novel.character_template,
          createdAt: novel.created_at.toISOString(),
          updatedAt: novel.updated_at.toISOString(),
        },
        chapter: {
          id: chapter.id,
          novelId: chapter.novel_id,
          orderIndex: chapter.order_index,
          title: chapter.title,
          content: chapterPlainContent,
          plotDirective: chapter.plot_directive,
          wordCount: chapter.word_count,
          status: chapter.status,
          generationLog: chapter.generation_log,
          createdAt: chapter.created_at.toISOString(),
          updatedAt: chapter.updated_at.toISOString(),
        },
        previousChapters,
        worldEntries: worldEntries.map((item) => ({
          id: item.id,
          novelId: item.novel_id,
          category: item.category,
          name: item.name,
          keywords: item.keywords,
          content: item.content,
          sourceChapter: item.source_chapter,
          autoExtracted: item.auto_extracted,
          confidence: item.confidence,
          isConfirmed: item.is_confirmed,
          createdAt: item.created_at.toISOString(),
          updatedAt: item.updated_at.toISOString(),
        })),
        characters: characters.map((item) => ({
          id: item.id,
          novelId: item.novel_id,
          name: item.name,
          aliases: item.aliases,
          description: item.description,
          personality: item.personality,
          relationships: item.relationships,
          arcSummary: item.arc_summary,
          firstAppear: item.first_appear,
          lastAppear: item.last_appear,
          status: item.status,
          extraProfile: item.extra_profile,
          fieldLocks: item.field_locks,
          autoExtracted: item.auto_extracted,
          isConfirmed: item.is_confirmed,
          createdAt: item.created_at.toISOString(),
          updatedAt: item.updated_at.toISOString(),
        })),
        events: events.map((item) => ({
          id: item.id,
          novelId: item.novel_id,
          title: item.title,
          keywords: item.keywords,
          summary: item.summary,
          sourceChapter: item.source_chapter,
          autoExtracted: item.auto_extracted,
          confidence: item.confidence,
          isConfirmed: item.is_confirmed,
          createdAt: item.created_at.toISOString(),
          updatedAt: item.updated_at.toISOString(),
        })),
        preset: presetDto,
        currentContent: currentPlainContent,
        selection: input.selection,
        wordTarget: input.wordTarget,
        authorName,
        userMessage: input.userMessage,
        action: input.action,
      },
      preset: presetDto,
      action: input.action,
      userMessage: input.userMessage,
    })
    const helperRuntime = createTavernHelperRuntime({
      preset: prompt.preset,
      promptContext: {
        novel: {
          id: novel.id,
          userId: novel.user_id,
          title: novel.title,
          description: novel.description,
          styleGuide: novel.style_guide,
          presetId: novel.preset_id,
          wordCountTarget: novel.word_count_target,
          status: novel.status,
          characterTemplate: novel.character_template,
          createdAt: novel.created_at.toISOString(),
          updatedAt: novel.updated_at.toISOString(),
        },
        chapter: {
          id: chapter.id,
          novelId: chapter.novel_id,
          orderIndex: chapter.order_index,
          title: chapter.title,
          content: chapterPlainContent,
          plotDirective: chapter.plot_directive,
          wordCount: chapter.word_count,
          status: chapter.status,
          generationLog: chapter.generation_log,
          createdAt: chapter.created_at.toISOString(),
          updatedAt: chapter.updated_at.toISOString(),
        },
        previousChapters,
        worldEntries: worldEntries.map((item) => ({
          id: item.id,
          novelId: item.novel_id,
          category: item.category,
          name: item.name,
          keywords: item.keywords,
          content: item.content,
          sourceChapter: item.source_chapter,
          autoExtracted: item.auto_extracted,
          confidence: item.confidence,
          isConfirmed: item.is_confirmed,
          createdAt: item.created_at.toISOString(),
          updatedAt: item.updated_at.toISOString(),
        })),
        characters: characters.map((item) => ({
          id: item.id,
          novelId: item.novel_id,
          name: item.name,
          aliases: item.aliases,
          description: item.description,
          personality: item.personality,
          relationships: item.relationships,
          arcSummary: item.arc_summary,
          firstAppear: item.first_appear,
          lastAppear: item.last_appear,
          status: item.status,
          extraProfile: item.extra_profile,
          fieldLocks: item.field_locks,
          autoExtracted: item.auto_extracted,
          isConfirmed: item.is_confirmed,
          createdAt: item.created_at.toISOString(),
          updatedAt: item.updated_at.toISOString(),
        })),
        events: events.map((item) => ({
          id: item.id,
          novelId: item.novel_id,
          title: item.title,
          keywords: item.keywords,
          summary: item.summary,
          sourceChapter: item.source_chapter,
          autoExtracted: item.auto_extracted,
          confidence: item.confidence,
          isConfirmed: item.is_confirmed,
          createdAt: item.created_at.toISOString(),
          updatedAt: item.updated_at.toISOString(),
        })),
        preset: presetDto,
        currentContent: currentPlainContent,
        selection: input.selection,
        wordTarget: input.wordTarget,
        authorName,
        userMessage: input.userMessage,
        action: input.action,
      },
      action: input.action,
    })
    await helperRuntime.emit(helperRuntime.tavernEventTypes.OAI_PRESET_CHANGED_AFTER)
    const promptReadyPayload = {
      chat: prompt.messages,
      dryRun: false,
      modelParams: prompt.modelParams,
      action: input.action,
    }
    await helperRuntime.emit(helperRuntime.tavernEventTypes.CHAT_COMPLETION_PROMPT_READY, promptReadyPayload)
    const combinePayload = {
      prompt: promptReadyPayload.chat,
      dryRun: false,
      promptType: 'chat_completion',
      modelParams: promptReadyPayload.modelParams,
      action: input.action,
    }
    await helperRuntime.emit(helperRuntime.tavernEventTypes.GENERATE_AFTER_COMBINE_PROMPTS, combinePayload)
    const runtimeMessages = Array.isArray(combinePayload.prompt) ? combinePayload.prompt : promptReadyPayload.chat
    const helperDiagnostics = helperRuntime.diagnostics
    const nativeStopRules = collectNativeStopRules({ preset: prompt.preset })
    const compatibleMessages = applyNativePromptCompatibility({
      preset: prompt.preset,
      messages: runtimeMessages,
      diagnostics: helperDiagnostics,
    })

    const estimatedInputTokens = compatibleMessages.reduce((sum, message) => sum + estimateTokens(message.content), 0)
    const quota = await usageService.assertWithinDailyLimit({
      userId,
      actionType: input.action,
      estimatedInputTokens,
      requestedMaxTokens: Number(prompt.modelParams.maxTokens ?? 2048),
    })
    const boundedModelParams: Record<string, unknown> = {
      ...prompt.modelParams,
      maxTokens: quota.allowedOutputTokens,
    }

    const isPreview = input.previewOnly && isSelectionAction(input.action)
    let snapshotId: string | null = null
    if (!isPreview && input.action !== 'chat_assist' && chapterPlainContent.trim()) {
      const snapshot = await createSnapshot({
        chapter_id: chapter.id,
        content: chapter.content,
        trigger_type: 'before_ai_edit',
      })
      snapshotId = snapshot.id
    }

    const credential = await platformKeyService.resolveCredential(userId)
    const streamStartedAt = performance.now()
    let rawOutputText = ''
    let outputText = ''
    let reasoningText = ''
    let streamUsage: StreamUsagePayload | null = null
    try {
      if (credential.source === 'mock') {
        throw new AppError(
          '当前正在使用演示模式，尚未配置可用的 AI 模型，因此不能生成真实正文。请先在个人设置或管理后台配置 API Key。',
          503,
          'AI_CREDENTIAL_NOT_CONFIGURED',
        )
      }

      await helperRuntime.emit(helperRuntime.tavernEventTypes.GENERATION_STARTED, input.action, {}, false)
      await helperRuntime.emit(helperRuntime.helperIframeEventTypes.GENERATION_STARTED, chapter.id)
      const requestAttempts = [
        { disableThinking: true },
        { disableThinking: false },
      ] as const

      for (let attemptIndex = 0; attemptIndex < requestAttempts.length; attemptIndex += 1) {
        const attempt = requestAttempts[attemptIndex] ?? requestAttempts[requestAttempts.length - 1]!
        const requestBody = buildStreamingRequestBody({
          model: credential.model,
          messages: compatibleMessages,
          boundedModelParams,
          disableThinking: attempt.disableThinking,
        })
        await helperRuntime.emit(helperRuntime.tavernEventTypes.GENERATE_AFTER_DATA, requestBody, false)

        try {
          for await (const chunk of streamOpenAiCompatible({
            apiBase: credential.apiBase,
            apiKey: credential.apiKey,
            model: credential.model,
            requestBody,
            signal,
            onUsage(nextUsage) {
              streamUsage = nextUsage
            },
          })) {
            rawOutputText += chunk.text ?? ''
            reasoningText += chunk.reasoning ?? ''

            const nextVisibleText = finalizeVisibleOutputText(rawOutputText, prompt.preset.regexScripts, nativeStopRules)
            const diffPayload = buildTokenDiff(outputText, nextVisibleText)
            outputText = nextVisibleText
            await helperRuntime.emit(helperRuntime.helperIframeEventTypes.STREAM_TOKEN_RECEIVED_INCREMENTALLY, {
              incrementalText: chunk.text ?? '',
              fullText: rawOutputText,
              visibleText: outputText,
              reasoning: reasoningText,
              generationId: chapter.id,
            })

            if (diffPayload) {
              await callbacks.onToken({
                ...diffPayload,
                reasoning: chunk.reasoning || undefined,
              })
              continue
            }

            if (chunk.reasoning) {
              await callbacks.onToken({
                mode: 'append',
                text: '',
                reasoning: chunk.reasoning,
              })
            }
          }
          break
        } catch (error) {
          if (
            error instanceof AppError &&
            error.code === 'MODEL_REQUEST_BAD_REQUEST' &&
            attempt.disableThinking &&
            attemptIndex < requestAttempts.length - 1
          ) {
            continue
          }

          throw error
        }
      }
    } catch (error) {
      await usageService.releaseQuotaLock(quota._lockKey)
      if (credential.platformKeyId && shouldMarkCredentialAsError(error)) {
        await platformKeyService.markError(
          credential.platformKeyId,
          error instanceof Error ? error.message : '模型调用失败',
        )
      }
      helperRuntime.destroy()
      throw error
    }

    if (signal.aborted) {
      await usageService.releaseQuotaLock(quota._lockKey)
      helperRuntime.destroy()
      throw new AppError('客户端已断开连接', 499, 'CLIENT_ABORTED')
    }

    if (!outputText.trim()) {
      await usageService.releaseQuotaLock(quota._lockKey)
      helperRuntime.destroy()
      throw new AppError('模型返回空正文，已中止保存', 502, 'EMPTY_MODEL_OUTPUT')
    }

    const generationEndedPayload = {
      text: outputText,
      rawText: rawOutputText,
      reasoning: reasoningText,
      generationId: chapter.id,
      action: input.action,
    }
    await helperRuntime.emit(helperRuntime.helperIframeEventTypes.STREAM_TOKEN_RECEIVED_FULLY, generationEndedPayload)
    await helperRuntime.emit(helperRuntime.helperIframeEventTypes.GENERATION_ENDED, generationEndedPayload)
    await helperRuntime.emit(helperRuntime.tavernEventTypes.GENERATION_ENDED, generationEndedPayload)
    outputText = finalizeVisibleOutputText(String(generationEndedPayload.text ?? outputText), prompt.preset.regexScripts, nativeStopRules)

    const finalContent = (() => {
      if (input.action === 'chat_assist') {
        return chapter.content
      }

      if (input.action === 'continue_writing') {
        return `${currentRichContent}${plainTextToHtml(outputText)}`
      }

      if (
        input.action === 'rewrite_selection' ||
        input.action === 'expand_selection' ||
        input.action === 'polish_selection'
      ) {
        return plainTextToHtml(replaceSelection(currentPlainContent, input.selection ?? '', outputText))
      }

      return plainTextToHtml(outputText)
    })()

    if (input.action !== 'chat_assist' && !(input.previewOnly && isSelectionAction(input.action))) {
      await updateChapter(chapter.id, {
        content: finalContent,
        word_count: countChineseWords(htmlToPlainText(finalContent)),
        status: 'draft',
        generation_log: {
          action: input.action,
          model: credential.model,
          updatedAt: new Date().toISOString(),
        },
      })
    }

    const estimatedOutput = estimateTokens(outputText)
    const usage = resolveAiUsage({
      rawUsage: streamUsage,
      estimatedInputTokens,
      estimatedOutputTokens: estimatedOutput,
      durationMs: Math.round(performance.now() - streamStartedAt),
      model: credential.model,
      apiKeySource: credential.source,
      platformKeyId: credential.platformKeyId,
    })

    await platformKeyService.markUsage(credential.platformKeyId, usage.totalTokens)
    await usageService.log({
      userId,
      novelId: novel.id,
      chapterId: chapter.id,
      actionType: input.action,
      model: usage.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      apiKeySource: usage.apiKeySource,
      platformKeyId: usage.platformKeyId,
      durationMs: usage.durationMs,
    })
    await usageService.releaseQuotaLock(quota._lockKey)

    const baseOrder = await getNextMessageOrder(chapter.id)
    await createChapterMessage({
      chapter_id: chapter.id,
      role: 'user',
      content: compatibleMessages[compatibleMessages.length - 1]?.content ?? input.userMessage ?? '',
      tokens_used: usage.inputTokens,
      order_index: baseOrder,
    })
    await createChapterMessage({
      chapter_id: chapter.id,
      role: 'assistant',
      content: outputText,
      reasoning: reasoningText || null,
      tokens_used: usage.outputTokens,
      order_index: baseOrder + 1,
    })

    await callbacks.onDone({
      chapterId: chapter.id,
      snapshotId,
      usage,
      helperDiagnostics,
    })
    helperRuntime.destroy()
  },
}
