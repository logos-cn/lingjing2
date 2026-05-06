import type { Character, Chapter, ProjectImportData } from '../types/models'

type JsonRecord = Record<string, unknown>

const chapterStatuses = new Set<Chapter['status']>(['outline', 'generating', 'draft', 'polished', 'final'])
const characterStatuses = new Set<Character['status']>(['active', 'deceased', 'departed', 'unknown'])

export const PROJECT_IMPORT_SAMPLE = JSON.stringify(
  {
    chapters: [
      {
        title: '第 1 章 雨夜入城',
        content:
          '夜雨把青石街冲得发亮。\n\n沈砚拖着湿透的斗篷走进北栈城，第一眼便看见城门下倒着的旧旗。',
        plotDirective: '开场建立压抑氛围，交代主角进入北栈城。',
      },
    ],
    characters: [
      {
        name: '沈砚',
        aliases: ['阿砚'],
        description: '男主，擅长情报搜集与潜行。',
        personality: '克制、谨慎、对旧案有执念。',
        status: 'active',
      },
    ],
    worldbook: [
      {
        category: 'location',
        name: '北栈城',
        keywords: ['边城', '商路', '雨夜'],
        content: '边境重镇，商旅与军报都会在此汇集。',
      },
    ],
    events: [
      {
        title: '北栈城夜袭',
        summary: '主角入城当夜遭遇不明势力试探，城内局势初步显露。',
      },
    ],
  },
  null,
  2,
)

export function parseProjectImportSource(input: string) {
  if (!input.trim()) {
    throw new Error('请先粘贴 JSON，或选择一个导出文件。')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(input)
  } catch {
    throw new Error('导入内容不是有效的 JSON，请检查括号、逗号和引号。')
  }

  const root = toRecord(parsed)
  if (!root) {
    throw new Error('导入内容必须是一个 JSON 对象。')
  }

  const payload: ProjectImportData = {
    chapters: normalizeChapters(readArray(root, ['chapters', 'chapterList', '章节', '章节正文'])),
    characters: normalizeCharacters(readArray(root, ['characters', 'characterCards', '角色', '角色卡'])),
    worldEntries: normalizeWorldEntries(readArray(root, ['worldEntries', 'worldbook', '世界书', '设定', '词条'])),
    events: normalizeEvents(readArray(root, ['events', 'eventLibrary', '事件', '事件资料'])),
  }

  return {
    payload,
    counts: {
      chapters: payload.chapters.length,
      characters: payload.characters.length,
      worldEntries: payload.worldEntries.length,
      events: payload.events.length,
    },
  }
}

function normalizeChapters(items: unknown[]): ProjectImportData['chapters'] {
  return items
    .map((item, index) => {
      if (typeof item === 'string') {
        const content = item.trim()
        return content
          ? {
              title: `第 ${index + 1} 章`,
              content,
              status: 'draft' as const,
            }
          : null
      }

      const record = toRecord(item)
      if (!record) return null

      const title = readString(record, ['title', 'name', '章节名', '标题'], `第 ${index + 1} 章`)
      const content = readString(record, ['content', 'text', 'body', '正文', '内容'])
      const plotDirective = readString(record, ['plotDirective', 'plot', 'summary', '剧情指导', '大纲', '备注'])
      const status = normalizeChapterStatus(readValue(record, ['status', '状态']), content)

      if (!title && !content && !plotDirective) {
        return null
      }

      return {
        title: title || `第 ${index + 1} 章`,
        content,
        plotDirective,
        status,
      }
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
}

function normalizeCharacters(items: unknown[]): ProjectImportData['characters'] {
  return items
    .map((item, index) => {
      const record = toRecord(item)
      if (!record) return null

      const name = readString(record, ['name', 'title', '角色名', '名称'], `角色 ${index + 1}`)
      const description = readString(record, ['description', 'content', '简介', '描述'])
      const personality = readString(record, ['personality', '性格'])
      const arcSummary = readString(record, ['arcSummary', 'arc', '成长线', '人物弧光'])
      const firstAppear = readNullableString(record, ['firstAppear', '首次出场'])
      const lastAppear = readNullableString(record, ['lastAppear', '最近出场'])

      if (!name && !description && !personality) {
        return null
      }

      return {
        name: name || `角色 ${index + 1}`,
        aliases: normalizeStringArray(readValue(record, ['aliases', 'alias', '别名', '称呼'])),
        description,
        personality,
        relationships: normalizeRelationships(readValue(record, ['relationships', 'relations', '关系'])),
        arcSummary,
        firstAppear,
        lastAppear,
        status: normalizeCharacterStatus(readValue(record, ['status', '状态'])),
      }
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
}

function normalizeWorldEntries(items: unknown[]): ProjectImportData['worldEntries'] {
  return items
    .map((item, index) => {
      if (typeof item === 'string') {
        const content = item.trim()
        return content
          ? {
              category: 'world',
              name: `词条 ${index + 1}`,
              content,
              keywords: [],
            }
          : null
      }

      const record = toRecord(item)
      if (!record) return null

      const name = readString(record, ['name', 'title', '词条名', '名称', '标题'], `词条 ${index + 1}`)
      const content = readString(record, ['content', 'description', 'summary', '正文', '内容', '简介'])

      if (!name && !content) {
        return null
      }

      return {
        category: readString(record, ['category', 'type', '分类'], 'world') || 'world',
        name: name || `词条 ${index + 1}`,
        keywords: normalizeStringArray(readValue(record, ['keywords', 'tags', '关键字', '关键词', '标签'])),
        content,
      }
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
}

function normalizeEvents(items: unknown[]): ProjectImportData['events'] {
  return items
    .map((item, index) => {
      if (typeof item === 'string') {
        const content = item.trim()
        return content
          ? {
              name: `事件 ${index + 1}`,
              content,
              keywords: [],
            }
          : null
      }

      const record = toRecord(item)
      if (!record) return null

      const name = readString(record, ['name', 'title', '事件名', '标题'], `事件 ${index + 1}`)
      const content = readString(record, ['content', 'summary', 'description', '正文', '内容', '摘要'])

      if (!name && !content) {
        return null
      }

      return {
        name: name || `事件 ${index + 1}`,
        keywords: normalizeStringArray(readValue(record, ['keywords', 'tags', '关键字', '关键词', '标签'])),
        content,
      }
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
}

function normalizeRelationships(value: unknown): Character['relationships'] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((item) => {
      const record = toRecord(item)
      if (!record) return null

      const target = readString(record, ['target', 'name', '对象', '目标'])
      const relation = readString(record, ['relation', 'type', '关系'])
      const detail = readString(record, ['detail', 'description', '说明'])

      if (!target || !relation) {
        return null
      }

      return {
        target,
        relation,
        ...(detail ? { detail } : {}),
      }
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
}

function normalizeChapterStatus(value: unknown, content: string) {
  if (typeof value === 'string' && chapterStatuses.has(value as Chapter['status'])) {
    return value as Chapter['status']
  }

  return content.trim() ? 'draft' : 'outline'
}

function normalizeCharacterStatus(value: unknown) {
  if (typeof value === 'string' && characterStatuses.has(value as Character['status'])) {
    return value as Character['status']
  }

  return 'unknown' as const
}

function normalizeStringArray(value: unknown) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean)
  }

  if (typeof value === 'string') {
    return value
      .split(/[\n,，、]/)
      .map((item) => item.trim())
      .filter(Boolean)
  }

  return []
}

function readArray(record: JsonRecord, keys: string[]) {
  const value = readValue(record, keys)
  return Array.isArray(value) ? value : []
}

function readString(record: JsonRecord, keys: string[], fallback = '') {
  const value = readValue(record, keys)
  if (value == null) return fallback
  const text = String(value).trim()
  return text || fallback
}

function readNullableString(record: JsonRecord, keys: string[]) {
  const value = readValue(record, keys)
  if (value == null) return null
  const text = String(value).trim()
  return text || null
}

function readValue(record: JsonRecord, keys: string[]) {
  for (const key of keys) {
    if (key in record) {
      return record[key]
    }
  }

  return undefined
}

function toRecord(value: unknown): JsonRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  return value as JsonRecord
}
