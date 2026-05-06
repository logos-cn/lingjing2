import { performance } from 'node:perf_hooks'

import { listChaptersByNovel } from '../models/chapter-model.js'
import { toNovelDto } from '../models/mappers.js'
import { findNovelByIdForUser, updateNovel } from '../models/novel-model.js'
import type { ChapterRow, StyleGuideExtractionResultDto } from '../types/domain.js'
import { AppError } from '../utils/errors.js'
import { clipText, countChineseWords, estimateTokens, htmlToPlainText } from '../utils/text.js'
import { platformKeyService } from './platform-key-service.js'
import { usageService } from './usage-service.js'

const STYLE_GUIDE_MAX_CHAPTERS = 100
const STYLE_GUIDE_MAX_CONTENT_LENGTH = 900_000
const STYLE_GUIDE_CHAPTER_SEPARATOR = '\n\n====================\n\n'
const STYLE_GUIDE_INITIAL_OUTPUT_TOKENS = 8_000
const STYLE_GUIDE_MAX_OUTPUT_TOKENS = 16_000
const STYLE_GUIDE_PROMPT_CHAPTER_FLOOR = 1_800
const STYLE_GUIDE_PROMPT_CHAPTER_CEILING = 12_000
const STYLE_GUIDE_PROMPT_CLIP_LENGTH = 2_400

function buildStyleGuidePromptText(styleGuide: string) {
  const normalized = styleGuide.trim()
  if (!normalized) {
    return ''
  }

  return clipText(normalized, STYLE_GUIDE_PROMPT_CLIP_LENGTH)
}

function buildStyleGuideChapterPackets(chapters: ChapterRow[]) {
  const selectedChapters = chapters
    .map((chapter) => ({
      chapter,
      plainContent: htmlToPlainText(chapter.content),
    }))
    .filter((item) => item.plainContent.trim())
    .slice(-STYLE_GUIDE_MAX_CHAPTERS)

  const perChapterLimit = Math.max(
    STYLE_GUIDE_PROMPT_CHAPTER_FLOOR,
    Math.min(
      STYLE_GUIDE_PROMPT_CHAPTER_CEILING,
      Math.floor(STYLE_GUIDE_MAX_CONTENT_LENGTH / Math.max(1, selectedChapters.length)),
    ),
  )

  const packets = selectedChapters.map(({ chapter, plainContent }) => ({
    id: chapter.id,
    title: chapter.title,
    plainContent: clipText(plainContent, perChapterLimit),
    originalWordCount: countChineseWords(plainContent),
  }))

  return {
    packets,
    chaptersUsed: packets.length,
    sourceWordCount: packets.reduce((sum, item) => sum + item.originalWordCount, 0),
  }
}

function buildStyleGuideMessages(input: {
  novelTitle: string
  novelDescription: string
  existingStyleGuide: string
  chapters: Array<{
    title: string
    plainContent: string
  }>
}) {
  const chapterText = input.chapters
    .map((chapter, index) =>
      [
        `样本章节 ${index + 1}`,
        `章节标题：${chapter.title}`,
        '正文：',
        chapter.plainContent || '无正文',
      ].join('\n'),
    )
    .join(STYLE_GUIDE_CHAPTER_SEPARATOR)

  return [
    {
      role: 'system' as const,
      content:
        '你是中文长篇小说文风分析助手。你要从提供的章节正文中总结作者稳定、可复用的写作习惯，并生成一份可直接用于后续仿写的文风规范。不要编造没有出现在正文里的特征，不要输出 JSON，不要写代码块。',
    },
    {
      role: 'user' as const,
      content: [
        '下面提供的是这部小说最近最多 100 章的正文样本，请直接基于这些章节做全局文风分析。',
        '',
        '请严格按以下结构输出，并使用中文小标题：',
        '一、Top 10 文风标签',
        '二、文风规范',
        '三、分析报告',
        '',
        '详细要求：',
        '1. Top 10 文风标签：合并反复出现的共性，提炼最显著的 10 个写作习惯或文风标签；每条用一句话概括。',
        '2. 文风规范：写成后续 AI 可直接遵守的创作规范。至少覆盖语言底色、句式节奏、叙事方式、人物描写、对话写法、修辞偏好、节奏控制、情绪处理、禁忌写法、收尾方式。',
        '3. 分析报告必须包含以下七节：',
        '   - 总览：语言底色与整体阅读感受',
        '   - 词汇与句法的惯性',
        '   - 叙事与描写的标志性手法',
        '   - 对话系统的模式',
        '   - 修辞偏好与核心意象',
        '   - 情节架构与节奏习惯',
        '   - 作者隐现的情感倾向与价值观',
        '4. 每个核心结论都必须附至少 3 条来自不同章节的原文证据，并标明章节标题。',
        '5. 证据必须尽量简短，只截取最能支撑判断的原句或短句，不要大段照抄。',
        '6. 输出时先给“文风规范”，再展开分析；让这份内容既能给作者看，也能直接被写作系统拿去使用。',
        '7. 如果当前样本与已有文风规范有冲突，请以这次提供的正文样本为准，重写规范，不要简单补丁式续写。',
        '',
        `作品：${input.novelTitle}`,
        `作品简介：${input.novelDescription.trim() || '无'}`,
        input.existingStyleGuide
          ? `现有文风规范（仅供参考，若与样本冲突请以样本为准）：\n${input.existingStyleGuide}`
          : '现有文风规范：当前为空，请从样本中直接生成。',
        '',
        '【全部数据】',
        chapterText,
      ].join('\n'),
    },
  ]
}

async function requestStyleGuideFromModel(input: {
  apiBase: string
  apiKey: string
  model: string
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  maxTokens: number
  maxTokensCeiling: number
}) {
  const requestAttempts = [
    { disableThinking: true },
    { disableThinking: false },
  ] as const

  for (let attemptIndex = 0; attemptIndex < requestAttempts.length; attemptIndex += 1) {
    const attempt = requestAttempts[attemptIndex] ?? requestAttempts[requestAttempts.length - 1]!
    let currentMaxTokens = Math.max(1, Math.floor(input.maxTokens))

    while (true) {
      const response = await fetch(`${input.apiBase}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${input.apiKey}`,
        },
        body: JSON.stringify({
          model: input.model,
          messages: input.messages,
          stream: false,
          temperature: 0.25,
          top_p: 1,
          max_tokens: currentMaxTokens,
          ...(attempt.disableThinking
            ? {
                thinking: {
                  type: 'disabled',
                },
              }
            : {}),
        }),
      })

      if (!response.ok) {
        const errorText = await response.text().catch(() => '')
        const compactError = errorText.replace(/\s+/g, ' ').trim()

        if (response.status === 400 && attemptIndex < requestAttempts.length - 1) {
          break
        }

        throw new AppError(
          compactError ? `文风提取模型请求失败: ${response.status} · ${compactError}` : `文风提取模型请求失败: ${response.status}`,
          502,
          'STYLE_GUIDE_MODEL_REQUEST_FAILED',
        )
      }

      const payload = (await response.json()) as {
        choices?: Array<{
          finish_reason?: string | null
          message?: {
            content?: string
            reasoning_content?: string
          }
        }>
        usage?: {
          prompt_tokens?: number
          completion_tokens?: number
          total_tokens?: number
        }
      }

      const choice = payload.choices?.[0]
      const content = choice?.message?.content?.trim() ?? ''
      const reasoningContent = choice?.message?.reasoning_content?.trim() ?? ''

      if (!content) {
        if (reasoningContent && attemptIndex < requestAttempts.length - 1) {
          break
        }

        throw new AppError(
          reasoningContent ? '文风提取模型只返回了思考过程，没有输出正式结果。' : '文风提取模型返回空结果。',
          502,
          'STYLE_GUIDE_MODEL_OUTPUT_EMPTY',
        )
      }

      if (choice?.finish_reason === 'length' && currentMaxTokens < input.maxTokensCeiling) {
        const nextMaxTokens = Math.min(input.maxTokensCeiling, currentMaxTokens * 2)
        if (nextMaxTokens > currentMaxTokens) {
          currentMaxTokens = nextMaxTokens
          continue
        }
      }

      const estimatedInputTokens = input.messages.reduce((sum, message) => sum + estimateTokens(message.content), 0)
      const estimatedOutputTokens = estimateTokens(content)

      return {
        text: content,
        usage: {
          inputTokens: payload.usage?.prompt_tokens ?? estimatedInputTokens,
          outputTokens: payload.usage?.completion_tokens ?? estimatedOutputTokens,
          totalTokens:
            payload.usage?.total_tokens ??
            (payload.usage?.prompt_tokens ?? estimatedInputTokens) +
              (payload.usage?.completion_tokens ?? estimatedOutputTokens),
        },
      }
    }
  }

  throw new AppError('文风提取模型调用失败。', 502, 'STYLE_GUIDE_MODEL_REQUEST_FAILED')
}

function buildMockStyleGuide(input: {
  novelTitle: string
  chaptersUsed: number
  sourceWordCount: number
}) {
  return [
    '一、Top 10 文风标签',
    '- 叙事视角稳定，倾向第三人称贴近式推进。',
    '- 情节推进强调人物选择与场景压力的同时发力。',
    '- 段落多以动作、情绪和环境互相咬合的方式展开。',
    '',
    '二、文风规范',
    '1. 以第三人称中文小说口吻写作，避免解释式旁白。',
    '2. 段落内部同时保留动作、心理和场景触感，不要只写对话。',
    '3. 收尾时给出轻微悬念或下一步压力。',
    '',
    '三、分析报告',
    `当前环境未启用真实模型，以上是为《${input.novelTitle}》生成的占位文风规范。样本章数 ${input.chaptersUsed}，样本文字约 ${input.sourceWordCount} 字。`,
  ].join('\n')
}

export const styleGuideService = {
  async extract(userId: string, novelId: string): Promise<StyleGuideExtractionResultDto> {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    const chapters = await listChaptersByNovel(novelId)
    const { packets, chaptersUsed, sourceWordCount } = buildStyleGuideChapterPackets(chapters)

    if (chaptersUsed === 0) {
      throw new AppError('最近 100 章里没有可用于分析的正文，请先写入章节正文后再提取文风。', 400, 'STYLE_GUIDE_NO_SOURCE_CHAPTERS')
    }

    const credential = await platformKeyService.resolveCredential(userId)
    const messages = buildStyleGuideMessages({
      novelTitle: novel.title,
      novelDescription: novel.description,
      existingStyleGuide: buildStyleGuidePromptText(novel.style_guide),
      chapters: packets,
    })

    const estimatedInputTokens = messages.reduce((sum, message) => sum + estimateTokens(message.content), 0)
    const quota = await usageService.assertWithinDailyLimit({
      userId,
      actionType: 'chat_assist',
      estimatedInputTokens,
      requestedMaxTokens: STYLE_GUIDE_MAX_OUTPUT_TOKENS,
    })

    const startedAt = performance.now()
    const result =
      credential.source === 'mock'
        ? {
            text: buildMockStyleGuide({
              novelTitle: novel.title,
              chaptersUsed,
              sourceWordCount,
            }),
            usage: {
              inputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
            },
          }
        : await requestStyleGuideFromModel({
            apiBase: credential.apiBase,
            apiKey: credential.apiKey,
            model: credential.model,
            messages,
            maxTokens: Math.min(STYLE_GUIDE_INITIAL_OUTPUT_TOKENS, quota.allowedOutputTokens),
            maxTokensCeiling: quota.allowedOutputTokens,
          })

    const durationMs = Math.round(performance.now() - startedAt)
    const updated = await updateNovel(novelId, {
      style_guide: result.text,
    })

    if (!updated) {
      throw new AppError('保存文风规范失败。', 500, 'STYLE_GUIDE_SAVE_FAILED')
    }

    if (result.usage.totalTokens > 0) {
      await platformKeyService.markUsage(credential.platformKeyId, result.usage.totalTokens)
      await usageService.log({
        userId,
        novelId,
        actionType: 'chat_assist',
        model: credential.source === 'mock' ? 'mock-style-guide' : credential.model,
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        totalTokens: result.usage.totalTokens,
        apiKeySource: credential.source,
        platformKeyId: credential.platformKeyId,
        durationMs,
      })
    }

    return {
      novel: toNovelDto(updated),
      styleGuide: result.text,
      chaptersUsed,
      sourceWordCount,
    }
  },
}
