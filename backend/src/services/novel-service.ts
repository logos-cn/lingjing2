import { getDb } from '../database/knex.js'
import { createChapter, listChaptersByNovel } from '../models/chapter-model.js'
import { toChapterDto, toNovelDto } from '../models/mappers.js'
import { createNovel, deleteNovel, findNovelByIdForUser, listNovelsByUser } from '../models/novel-model.js'
import type { CharacterTemplateField, CharacterRow } from '../types/domain.js'
import { listPresetsForUser } from '../models/preset-model.js'
import { AppError } from '../utils/errors.js'
import {
  getDefaultCharacterTemplate,
  sanitizeCharacterExtraProfile,
  sanitizeCharacterFieldLocks,
  sanitizeCharacterTemplate,
} from '../utils/character-template.js'
import { countChineseWords, plainTextToHtml } from '../utils/text.js'

function looksLikeHtml(text: string) {
  return /<\/?[a-z][\s\S]*>/i.test(text)
}

function normalizeImportedChapterContent(text: string) {
  const normalized = text.trim()
  if (!normalized) {
    return ''
  }

  return looksLikeHtml(normalized) ? normalized : plainTextToHtml(normalized)
}

function serializeCharacterRelationships(
  relationships: Array<{ target: string; relation: string; detail?: string }> | undefined,
) {
  return JSON.stringify(relationships ?? [])
}

function serializeCharacterTemplate(template: CharacterTemplateField[]) {
  return JSON.stringify(template)
}

function hasOwn<T extends object, K extends PropertyKey>(value: T, key: K): value is T & Record<K, unknown> {
  return Object.prototype.hasOwnProperty.call(value, key)
}

async function syncCharacterTemplateForNovel(
  trx: ReturnType<typeof getDb>,
  novelId: string,
  template: CharacterTemplateField[],
) {
  const rows = await trx<CharacterRow>('novel_characters').where({ novel_id: novelId }).select('*')
  if (rows.length === 0) return

  // Build batch UPDATE with CASE expressions — single DB round-trip for all rows
  const extraProfileCases: string[] = []
  const fieldLocksCases: string[] = []
  const ids: string[] = []

  for (const row of rows) {
    const nextExtraProfile = sanitizeCharacterExtraProfile(row.extra_profile, template)
    const nextFieldLocks = sanitizeCharacterFieldLocks(row.field_locks, template)
    ids.push(row.id)
    extraProfileCases.push(`WHEN '${row.id}' THEN '${JSON.stringify(nextExtraProfile).replace(/'/g, "''")}'`)
    fieldLocksCases.push(`WHEN '${row.id}' THEN '${JSON.stringify(nextFieldLocks).replace(/'/g, "''")}'`)
  }

  const idList = ids.map((id) => `'${id}'`).join(', ')
  await trx.raw(`
    UPDATE novel_characters SET
      extra_profile = CASE id ${extraProfileCases.join(' ')} END,
      field_locks = CASE id ${fieldLocksCases.join(' ')} END,
      updated_at = NOW()
    WHERE id IN (${idList})
  `)
}

export const novelService = {
  async create(userId: string, input: {
    title: string
    description?: string
    presetId?: string | null
    wordCountTarget?: number
  }) {
    const presets = await listPresetsForUser(userId)
    const defaultPreset = presets.find((item) => item.is_default) ?? presets[0] ?? null

    const novel = await createNovel({
      user_id: userId,
      title: input.title,
      description: input.description ?? '',
      style_guide: '',
      preset_id: input.presetId ?? defaultPreset?.id ?? null,
      word_count_target: input.wordCountTarget ?? 5_000,
    })

    const chapter = await createChapter({
      novel_id: novel.id,
      order_index: 1,
      title: '第 1 章 开篇',
    })

    return {
      novel: toNovelDto(novel),
      firstChapter: toChapterDto(chapter),
    }
  },

  async list(userId: string) {
    const rows = await listNovelsByUser(userId)
    return rows.map(toNovelDto)
  },

  async get(userId: string, novelId: string) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    const chapters = await listChaptersByNovel(novel.id)
    return {
      novel: toNovelDto(novel),
      chapters: chapters.map(toChapterDto),
    }
  },

  async update(userId: string, novelId: string, patch: {
    title?: string
    description?: string
    styleGuide?: string
    presetId?: string | null
    wordCountTarget?: number
    status?: 'drafting' | 'completed' | 'archived'
    characterTemplate?: CharacterTemplateField[]
  }) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    const nextCharacterTemplate = patch.characterTemplate
      ? sanitizeCharacterTemplate(patch.characterTemplate)
      : novel.character_template ?? getDefaultCharacterTemplate()

    const updated = await getDb().transaction(async (trx) => {
      const [row] = await trx('novels')
        .where({ id: novelId })
        .update({
          title: hasOwn(patch, 'title') ? (patch.title ?? novel.title) : novel.title,
          description: hasOwn(patch, 'description') ? (patch.description ?? novel.description) : novel.description,
          style_guide: hasOwn(patch, 'styleGuide') ? (patch.styleGuide ?? novel.style_guide) : novel.style_guide,
          preset_id: hasOwn(patch, 'presetId') ? (patch.presetId ?? null) : novel.preset_id,
          word_count_target: hasOwn(patch, 'wordCountTarget')
            ? (patch.wordCountTarget ?? novel.word_count_target)
            : novel.word_count_target,
          status: hasOwn(patch, 'status') ? (patch.status ?? novel.status) : novel.status,
          character_template: serializeCharacterTemplate(nextCharacterTemplate),
          updated_at: trx.fn.now(),
        })
        .returning('*')

      if (patch.characterTemplate) {
        await syncCharacterTemplateForNovel(trx, novelId, nextCharacterTemplate)
      }

      return row
    })

    if (!updated) {
      throw new AppError('更新小说失败', 500, 'NOVEL_UPDATE_FAILED')
    }

    return toNovelDto(updated)
  },

  async importProjectData(userId: string, novelId: string, input: {
    clearExisting?: boolean
    chapters?: Array<{
      title: string
      content?: string
      plotDirective?: string
      status?: 'outline' | 'generating' | 'draft' | 'polished' | 'final'
    }>
    characters?: Array<{
      name: string
      aliases?: string[]
      description?: string
      personality?: string
      relationships?: Array<{ target: string; relation: string; detail?: string }>
      arcSummary?: string
      firstAppear?: string | null
      lastAppear?: string | null
      status?: 'active' | 'deceased' | 'departed' | 'unknown'
    }>
    worldEntries?: Array<{
      category?: string
      name: string
      keywords?: string[]
      content?: string
    }>
    events?: Array<{
      name: string
      keywords?: string[]
      content?: string
    }>
  }) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    return getDb().transaction(async (trx) => {
      if (input.clearExisting) {
        await trx('novel_events').where({ novel_id: novelId }).delete()
        await trx('novel_world_entries').where({ novel_id: novelId }).delete()
        await trx('novel_characters').where({ novel_id: novelId }).delete()
        await trx('chapters').where({ novel_id: novelId }).delete()
      }

      const currentChapterCount = input.clearExisting
        ? 0
        : Number(
            (
              await trx('chapters')
                .where({ novel_id: novelId })
                .count<{ count: string }>('id as count')
                .first()
            )?.count ?? 0,
          )

      let nextOrderIndex = currentChapterCount + 1

      for (const chapter of input.chapters ?? []) {
        const content = normalizeImportedChapterContent(chapter.content ?? '')
        await trx('chapters').insert({
          novel_id: novelId,
          order_index: nextOrderIndex,
          title: chapter.title,
          content,
          plot_directive: chapter.plotDirective ?? '',
          word_count: countChineseWords(content),
          status: chapter.status ?? (content ? 'draft' : 'outline'),
          generation_log: null,
        })
        nextOrderIndex += 1
      }

      for (const character of input.characters ?? []) {
        await trx('novel_characters').insert({
          novel_id: novelId,
          name: character.name,
          aliases: character.aliases ?? [],
          description: character.description ?? '',
          personality: character.personality ?? '',
          relationships: serializeCharacterRelationships(character.relationships),
          arc_summary: character.arcSummary ?? '',
          first_appear: character.firstAppear ?? null,
          last_appear: character.lastAppear ?? null,
          status: character.status ?? 'unknown',
          extra_profile: '{}',
          field_locks: '{}',
          auto_extracted: false,
          is_confirmed: true,
        })
      }

      for (const entry of input.worldEntries ?? []) {
        await trx('novel_world_entries').insert({
          novel_id: novelId,
          category: entry.category ?? 'world',
          name: entry.name,
          keywords: entry.keywords ?? [],
          content: entry.content ?? '',
          source_chapter: null,
          auto_extracted: false,
          confidence: 1,
          is_confirmed: true,
        })
      }

      for (const event of input.events ?? []) {
        await trx('novel_events').insert({
          novel_id: novelId,
          title: event.name,
          keywords: event.keywords ?? [],
          summary: event.content ?? '',
          source_chapter: null,
          auto_extracted: false,
          confidence: 1,
          is_confirmed: true,
        })
      }

      await trx('novels').where({ id: novelId }).update({ updated_at: trx.fn.now() })

      return {
        clearedExisting: Boolean(input.clearExisting),
        imported: {
          chapters: input.chapters?.length ?? 0,
          characters: input.characters?.length ?? 0,
          worldEntries: input.worldEntries?.length ?? 0,
          events: input.events?.length ?? 0,
        },
      }
    })
  },

  async archive(userId: string, novelId: string) {
    return this.update(userId, novelId, { status: 'archived' })
  },

  async remove(userId: string, novelId: string) {
    const novel = await findNovelByIdForUser(novelId, userId)
    if (!novel) {
      throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
    }

    await deleteNovel(novelId)
  },
}
