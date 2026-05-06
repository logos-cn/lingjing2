import {
  createCharacter,
  deleteCharacter,
  findCharacterById,
  listCharactersByNovel,
  updateCharacter,
} from '../models/library-model.js'
import { toCharacterDto } from '../models/mappers.js'
import type { CharacterRow } from '../types/domain.js'
import { findNovelByIdForUser } from '../models/novel-model.js'
import { sanitizeCharacterExtraProfile, sanitizeCharacterFieldLocks } from '../utils/character-template.js'
import { AppError } from '../utils/errors.js'

async function ensureNovelAccess(userId: string, novelId: string) {
  const novel = await findNovelByIdForUser(novelId, userId)
  if (!novel) {
    throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
  }

  return novel
}

function hasOwn(value: Record<string, unknown>, key: string) {
  return Object.prototype.hasOwnProperty.call(value, key)
}

function isFieldLocked(fieldLocks: Record<string, boolean>, key: string) {
  return fieldLocks[key] === true
}

function applyLockedCharacterPatch(
  row: CharacterRow,
  patch: Record<string, unknown>,
  nextFieldLocks: Record<string, boolean>,
) {
  const normalizedPatch = { ...patch }

  if (hasOwn(normalizedPatch, 'name') && isFieldLocked(nextFieldLocks, 'name')) {
    normalizedPatch.name = row.name
  }
  if (hasOwn(normalizedPatch, 'aliases') && isFieldLocked(nextFieldLocks, 'aliases')) {
    normalizedPatch.aliases = row.aliases
  }
  if (hasOwn(normalizedPatch, 'description') && isFieldLocked(nextFieldLocks, 'description')) {
    normalizedPatch.description = row.description
  }
  if (hasOwn(normalizedPatch, 'personality') && isFieldLocked(nextFieldLocks, 'personality')) {
    normalizedPatch.personality = row.personality
  }
  if (hasOwn(normalizedPatch, 'relationships') && isFieldLocked(nextFieldLocks, 'relationships')) {
    normalizedPatch.relationships = row.relationships
  }
  if (hasOwn(normalizedPatch, 'arcSummary')) {
    normalizedPatch.arc_summary = isFieldLocked(nextFieldLocks, 'arcSummary') ? row.arc_summary : normalizedPatch.arcSummary
    delete normalizedPatch.arcSummary
  }
  if (hasOwn(normalizedPatch, 'arc_summary') && isFieldLocked(nextFieldLocks, 'arcSummary')) {
    normalizedPatch.arc_summary = row.arc_summary
  }
  if (hasOwn(normalizedPatch, 'firstAppear')) {
    normalizedPatch.first_appear = isFieldLocked(nextFieldLocks, 'firstAppear') ? row.first_appear : normalizedPatch.firstAppear
    delete normalizedPatch.firstAppear
  }
  if (hasOwn(normalizedPatch, 'first_appear') && isFieldLocked(nextFieldLocks, 'firstAppear')) {
    normalizedPatch.first_appear = row.first_appear
  }
  if (hasOwn(normalizedPatch, 'lastAppear')) {
    normalizedPatch.last_appear = isFieldLocked(nextFieldLocks, 'lastAppear') ? row.last_appear : normalizedPatch.lastAppear
    delete normalizedPatch.lastAppear
  }
  if (hasOwn(normalizedPatch, 'last_appear') && isFieldLocked(nextFieldLocks, 'lastAppear')) {
    normalizedPatch.last_appear = row.last_appear
  }
  if (hasOwn(normalizedPatch, 'status') && isFieldLocked(nextFieldLocks, 'status')) {
    normalizedPatch.status = row.status
  }

  return normalizedPatch
}

export const characterService = {
  async create(userId: string, novelId: string, input: {
    name: string
    aliases?: string[]
    description?: string
    personality?: string
    relationships?: Array<{ target: string; relation: string; detail?: string }>
    arcSummary?: string
    firstAppear?: string | null
    lastAppear?: string | null
    status?: 'active' | 'deceased' | 'departed' | 'unknown'
    extraProfile?: Record<string, string>
    fieldLocks?: Record<string, boolean>
  }) {
    const novel = await ensureNovelAccess(userId, novelId)
    const row = await createCharacter({
      novel_id: novelId,
      name: input.name,
      aliases: input.aliases ?? [],
      description: input.description ?? '',
      personality: input.personality ?? '',
      relationships: input.relationships ?? [],
      arc_summary: input.arcSummary ?? '',
      first_appear: input.firstAppear ?? null,
      last_appear: input.lastAppear ?? null,
      status: input.status ?? 'unknown',
      extra_profile: sanitizeCharacterExtraProfile(input.extraProfile, novel.character_template),
      field_locks: sanitizeCharacterFieldLocks(input.fieldLocks, novel.character_template),
      auto_extracted: false,
      is_confirmed: true,
    })
    return toCharacterDto(row)
  },

  async list(userId: string, novelId: string, confirmed?: boolean) {
    await ensureNovelAccess(userId, novelId)
    const rows = await listCharactersByNovel(novelId, confirmed)
    return rows.map(toCharacterDto)
  },

  async update(userId: string, novelId: string, characterId: string, patch: Record<string, unknown>) {
    const novel = await ensureNovelAccess(userId, novelId)
    const row = await findCharacterById(characterId)
    if (!row || row.novel_id !== novelId) {
      throw new AppError('角色不存在', 404, 'CHARACTER_NOT_FOUND')
    }
    let normalizedPatch = { ...patch }
    const nextFieldLocks = hasOwn(normalizedPatch, 'fieldLocks')
      ? sanitizeCharacterFieldLocks(
          {
            ...row.field_locks,
            ...(normalizedPatch.fieldLocks && typeof normalizedPatch.fieldLocks === 'object'
              ? (normalizedPatch.fieldLocks as Record<string, unknown>)
              : {}),
          },
          novel.character_template,
        )
      : sanitizeCharacterFieldLocks(row.field_locks, novel.character_template)

    if ('extraProfile' in normalizedPatch) {
      const nextExtraProfile = sanitizeCharacterExtraProfile(normalizedPatch.extraProfile, novel.character_template)
      for (const field of novel.character_template) {
        if (!field.builtIn && isFieldLocked(nextFieldLocks, field.key)) {
          nextExtraProfile[field.key] = row.extra_profile[field.key] ?? ''
        }
      }
      normalizedPatch.extra_profile = nextExtraProfile
      delete normalizedPatch.extraProfile
    }

    if (hasOwn(normalizedPatch, 'fieldLocks')) {
      normalizedPatch.field_locks = nextFieldLocks
      delete normalizedPatch.fieldLocks
    }

    normalizedPatch = applyLockedCharacterPatch(row, normalizedPatch, nextFieldLocks)

    const updated = await updateCharacter(characterId, normalizedPatch)
    if (!updated) {
      throw new AppError('更新角色失败', 500, 'CHARACTER_UPDATE_FAILED')
    }
    return toCharacterDto(updated)
  },

  async remove(userId: string, novelId: string, characterId: string) {
    await ensureNovelAccess(userId, novelId)
    const row = await findCharacterById(characterId)
    if (!row || row.novel_id !== novelId) {
      throw new AppError('角色不存在', 404, 'CHARACTER_NOT_FOUND')
    }
    await deleteCharacter(characterId)
  },

  async confirm(userId: string, novelId: string, characterId: string) {
    return this.update(userId, novelId, characterId, { is_confirmed: true })
  },

  async relationships(userId: string, novelId: string) {
    const characters = await this.list(userId, novelId, true)
    return characters.map((character) => ({
      id: character.id,
      name: character.name,
      relationships: character.relationships,
    }))
  },
}
