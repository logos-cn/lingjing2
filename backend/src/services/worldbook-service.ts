import {
  createWorldEntry,
  deleteWorldEntry,
  findWorldEntryById,
  listWorldEntriesByNovel,
  updateWorldEntry,
} from '../models/library-model.js'
import { toWorldEntryDto } from '../models/mappers.js'
import { findNovelByIdForUser } from '../models/novel-model.js'
import { platformKeyService } from './platform-key-service.js'
import { usageService } from './usage-service.js'
import { AppError } from '../utils/errors.js'
import { clipText, estimateTokens } from '../utils/text.js'

const WORLD_ENTRY_CATEGORY_PRESETS = [
  '时代背景',
  '势力设定',
  '人物组织',
  '地点设定',
  '职位设定',
  '功法设定',
  '物品设定',
  '规则设定',
]

function cleanText(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeEntityKey(value: string) {
  return cleanText(value)
    .toLocaleLowerCase('zh-CN')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
}

function uniqueStrings(values: string[]) {
  const seen = new Set<string>()
  const result: string[] = []

  for (const value of values) {
    const cleaned = cleanText(value)
    const key = normalizeEntityKey(cleaned)
    if (!cleaned || !key || seen.has(key)) {
      continue
    }
    seen.add(key)
    result.push(cleaned)
  }

  return result
}

function parseAssistantJson(text: string) {
  const normalized = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')

  const firstBrace = normalized.indexOf('{')
  const lastBrace = normalized.lastIndexOf('}')
  const payload = firstBrace >= 0 && lastBrace > firstBrace
    ? normalized.slice(firstBrace, lastBrace + 1)
    : normalized

  return JSON.parse(payload) as {
    reply?: string
    operations?: Array<{
      action?: 'create' | 'update' | 'delete'
      targetName?: string
      name?: string
      category?: string
      keywords?: string[]
      content?: string
    }>
  }
}

async function requestWorldbookAssistant(input: {
  apiBase: string
  apiKey: string
  model: string
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
  maxTokens: number
}) {
  const response = await fetch(`${input.apiBase}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.apiKey}`,
    },
    body: JSON.stringify({
      model: input.model,
      messages: input.messages,
      temperature: 0.3,
      top_p: 1,
      max_tokens: input.maxTokens,
    }),
  })

  if (!response.ok) {
    throw new AppError(`世界书助手调用失败: ${response.status}`, 502, 'WORLDBOOK_ASSISTANT_FAILED')
  }

  const data = await response.json() as {
    choices?: Array<{
      message?: {
        content?: string
      }
    }>
  }

  const content = data.choices?.[0]?.message?.content ?? ''
  if (!content.trim()) {
    throw new AppError('世界书助手返回了空结果', 502, 'WORLDBOOK_ASSISTANT_EMPTY')
  }

  return content
}

function assertWorldbookCategory(category: string | undefined) {
  if (category?.trim().toLowerCase() === 'event') {
    throw new AppError('事件资料库已独立，请使用事件接口', 400, 'EVENT_CATEGORY_MOVED')
  }
}

async function ensureNovelAccess(userId: string, novelId: string) {
  const novel = await findNovelByIdForUser(novelId, userId)
  if (!novel) {
    throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
  }

  return novel
}

function buildEntryMatchIndex(entries: Awaited<ReturnType<typeof listWorldEntriesByNovel>>) {
  const map = new Map<string, (typeof entries)[number]>()

  for (const entry of entries) {
    for (const key of [entry.name, ...entry.keywords]) {
      const normalized = normalizeEntityKey(key)
      if (normalized && !map.has(normalized)) {
        map.set(normalized, entry)
      }
    }
  }

  return map
}

export const worldbookService = {
  async create(userId: string, novelId: string, input: {
    category: string
    name: string
    keywords?: string[]
    content?: string
  }) {
    await ensureNovelAccess(userId, novelId)
    assertWorldbookCategory(input.category)
    const row = await createWorldEntry({
      novel_id: novelId,
      category: input.category,
      name: input.name,
      keywords: input.keywords ?? [],
      content: input.content ?? '',
      auto_extracted: false,
      is_confirmed: true,
    })
    return toWorldEntryDto(row)
  },

  async list(userId: string, novelId: string, filters?: { confirmed?: boolean; category?: string }) {
    await ensureNovelAccess(userId, novelId)
    assertWorldbookCategory(filters?.category)
    const rows = await listWorldEntriesByNovel(novelId, filters)
    return rows.map(toWorldEntryDto)
  },

  async update(userId: string, novelId: string, entryId: string, patch: Record<string, unknown>) {
    await ensureNovelAccess(userId, novelId)
    assertWorldbookCategory(typeof patch.category === 'string' ? patch.category : undefined)
    const row = await findWorldEntryById(entryId)
    if (!row || row.novel_id !== novelId) {
      throw new AppError('世界书条目不存在', 404, 'WORLD_ENTRY_NOT_FOUND')
    }
    const updated = await updateWorldEntry(entryId, patch)
    if (!updated) {
      throw new AppError('更新世界书失败', 500, 'WORLD_ENTRY_UPDATE_FAILED')
    }
    return toWorldEntryDto(updated)
  },

  async remove(userId: string, novelId: string, entryId: string) {
    await ensureNovelAccess(userId, novelId)
    const row = await findWorldEntryById(entryId)
    if (!row || row.novel_id !== novelId) {
      throw new AppError('世界书条目不存在', 404, 'WORLD_ENTRY_NOT_FOUND')
    }
    await deleteWorldEntry(entryId)
  },

  async confirm(userId: string, novelId: string, entryId: string) {
    return this.update(userId, novelId, entryId, { is_confirmed: true })
  },

  async assist(userId: string, novelId: string, message: string) {
    const novel = await ensureNovelAccess(userId, novelId)
    const entries = await listWorldEntriesByNovel(novelId)
    const trimmedMessage = cleanText(message)

    if (!trimmedMessage) {
      throw new AppError('请输入你希望整理的世界书内容', 400, 'WORLDBOOK_ASSISTANT_EMPTY_MESSAGE')
    }

    const serializedEntries = entries
      .slice(0, 80)
      .map((entry) => ({
        id: entry.id,
        name: entry.name,
        category: entry.category,
        keywords: entry.keywords,
        content: clipText(entry.content, 220),
      }))

    const messages = [
      {
        role: 'system' as const,
        content:
          `你是中文小说作者的世界书整理助手。你要根据作者要求，直接给出可执行的世界书修改方案。\n` +
          `请严格返回 JSON，不要附带解释，不要使用 Markdown 代码块。\n` +
          `JSON 结构：{"reply":"给作者的中文说明","operations":[{"action":"create|update|delete","targetName":"原条目名，可选","name":"条目名","category":"分类","keywords":["关键词"],"content":"条目内容"}]}\n` +
          `要求：\n` +
          `1. content 只保留作者真正写作需要的设定信息，尽量控制在 400 字以内。\n` +
          `2. category 优先使用这些分类：${WORLD_ENTRY_CATEGORY_PRESETS.join('、')}。\n` +
          `3. 如果作者是在补充已有条目，优先使用 update。\n` +
          `4. reply 用自然中文告诉作者你做了什么。\n` +
          `5. 不要生成事件库内容。`,
      },
      {
        role: 'user' as const,
        content:
          `小说标题：${novel.title}\n` +
          `小说简介：${novel.description || '暂无简介'}\n` +
          `当前世界书：${JSON.stringify(serializedEntries, null, 2)}\n` +
          `作者要求：${trimmedMessage}`,
      },
    ]

    const credential = await platformKeyService.resolveCredential(userId)
    const estimatedInputTokens = messages.reduce((sum, item) => sum + estimateTokens(item.content), 0)
    const quota = await usageService.assertWithinDailyLimit({
      userId,
      actionType: 'chat_assist',
      estimatedInputTokens,
      requestedMaxTokens: 1_200,
    })

    let responseText = ''
    try {
      responseText =
        credential.source === 'mock'
          ? JSON.stringify({
              reply: '当前环境没有启用真实模型，我先按你的要求补了一条世界书草稿。',
              operations: [
                {
                  action: 'create',
                  name: '待完善设定',
                  category: '规则设定',
                  keywords: ['待完善'],
                  content: clipText(trimmedMessage, 400),
                },
              ],
            })
          : await requestWorldbookAssistant({
              apiBase: credential.apiBase,
              apiKey: credential.apiKey,
              model: credential.model,
              messages,
              maxTokens: quota.allowedOutputTokens,
            })
    } catch (error) {
      if (credential.platformKeyId) {
        await platformKeyService.markError(
          credential.platformKeyId,
          error instanceof Error ? error.message : '世界书助手调用失败',
        )
      }
      throw error
    }

    let parsed: ReturnType<typeof parseAssistantJson>
    try {
      parsed = parseAssistantJson(responseText)
    } catch (error) {
      if (credential.platformKeyId) {
        await platformKeyService.markError(
          credential.platformKeyId,
          error instanceof Error ? error.message : '世界书助手返回内容无法解析',
        )
      }
      throw new AppError('世界书助手返回内容无法识别，请换一种说法再试', 502, 'WORLDBOOK_ASSISTANT_INVALID')
    }

    const operations = Array.isArray(parsed.operations) ? parsed.operations : []
    const entryIndex = buildEntryMatchIndex(entries)
    const items: Array<{ action: 'create' | 'update' | 'delete'; name: string; category: string; summary: string }> = []

    for (const operation of operations) {
      const action = operation.action ?? 'update'
      const candidateName = cleanText(operation.name)
      const targetName = cleanText(operation.targetName) || candidateName
      const match = entryIndex.get(normalizeEntityKey(targetName))
      const category = cleanText(operation.category) || match?.category || '规则设定'
      const keywords = uniqueStrings(operation.keywords ?? [])
      const content = clipText(cleanText(operation.content), 400)

      if (action === 'delete') {
        if (match) {
          await deleteWorldEntry(match.id)
          items.push({
            action: 'delete',
            name: match.name,
            category: match.category,
            summary: '已从世界书中移除这条内容。',
          })
        }
        continue
      }

      if (!candidateName && !match) {
        continue
      }

      if (match) {
        const updated = await updateWorldEntry(match.id, {
          category,
          name: candidateName || match.name,
          keywords: keywords.length > 0 ? keywords : match.keywords,
          content: content || match.content,
          auto_extracted: true,
          is_confirmed: true,
        })
        if (updated) {
          items.push({
            action: 'update',
            name: updated.name,
            category: updated.category,
            summary: clipText(updated.content, 80) || '已更新这条世界书内容。',
          })
          entryIndex.set(normalizeEntityKey(updated.name), updated)
        }
        continue
      }

      if (!candidateName) {
        continue
      }

      const created = await createWorldEntry({
        novel_id: novelId,
        category,
        name: candidateName,
        keywords,
        content,
        auto_extracted: true,
        is_confirmed: true,
        confidence: 1,
      })
      items.push({
        action: 'create',
        name: created.name,
        category: created.category,
        summary: clipText(created.content, 80) || '已新增一条世界书内容。',
      })
      entryIndex.set(normalizeEntityKey(created.name), created)
    }

    const outputTokens = estimateTokens(responseText)
    if (credential.platformKeyId) {
      await platformKeyService.markUsage(credential.platformKeyId, estimatedInputTokens + outputTokens)
    }

    await usageService.log({
      userId,
      novelId,
      chapterId: null,
      actionType: 'chat_assist',
      model: credential.model,
      inputTokens: estimatedInputTokens,
      outputTokens,
      totalTokens: estimatedInputTokens + outputTokens,
      apiKeySource: credential.source,
      platformKeyId: credential.platformKeyId,
      durationMs: 0,
    })

    return {
      reply: cleanText(parsed.reply) || (items.length > 0 ? `这次我已经替你整理了 ${items.length} 条世界书内容。` : '这次没有找到合适的可修改条目。'),
      items,
    }
  },
}
