import { getDb } from '../database/knex.js'
import type { CharacterRow, NovelEventRow, WorldEntryRow } from '../types/domain.js'

function serializeCharacterRelationships(
  relationships: Array<{ target: string; relation: string; detail?: string }> | undefined,
) {
  return JSON.stringify(relationships ?? [])
}

function serializeCharacterExtraProfile(extraProfile: Record<string, string> | undefined) {
  return JSON.stringify(extraProfile ?? {})
}

function serializeCharacterFieldLocks(fieldLocks: Record<string, boolean> | undefined) {
  return JSON.stringify(fieldLocks ?? {})
}

export async function listWorldEntriesByNovel(
  novelId: string,
  filters?: {
    confirmed?: boolean
    category?: string
  },
) {
  const query = getDb()<WorldEntryRow>('novel_world_entries').where({ novel_id: novelId })

  if (filters?.confirmed != null) {
    query.andWhere({ is_confirmed: filters.confirmed })
  }

  if (filters?.category) {
    query.andWhere({ category: filters.category })
  } else {
    query.whereRaw('lower(category) <> ?', ['event'])
  }

  return query.orderBy([{ column: 'is_confirmed', order: 'desc' }, { column: 'updated_at', order: 'desc' }])
}

export async function findWorldEntryById(id: string) {
  return (await getDb()<WorldEntryRow>('novel_world_entries').where({ id }).first()) ?? null
}

export async function createWorldEntry(input: Partial<WorldEntryRow> & { novel_id: string; name: string; category: string }) {
  const [row] = await getDb()<WorldEntryRow>('novel_world_entries')
    .insert({
      novel_id: input.novel_id,
      category: input.category,
      name: input.name,
      keywords: input.keywords ?? [],
      content: input.content ?? '',
      source_chapter: input.source_chapter ?? null,
      auto_extracted: input.auto_extracted ?? false,
      confidence: input.confidence ?? 1,
      is_confirmed: input.is_confirmed ?? true,
    })
    .returning('*')

  return row
}

export async function updateWorldEntry(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<WorldEntryRow>('novel_world_entries')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function deleteWorldEntry(id: string) {
  await getDb()('novel_world_entries').where({ id }).delete()
}

export async function listCharactersByNovel(novelId: string, confirmed?: boolean) {
  const query = getDb()<CharacterRow>('novel_characters').where({ novel_id: novelId })
  if (confirmed != null) {
    query.andWhere({ is_confirmed: confirmed })
  }
  return query.orderBy([{ column: 'is_confirmed', order: 'desc' }, { column: 'updated_at', order: 'desc' }])
}

export async function findCharacterById(id: string) {
  return (await getDb()<CharacterRow>('novel_characters').where({ id }).first()) ?? null
}

export async function createCharacter(input: Partial<CharacterRow> & { novel_id: string; name: string }) {
  const [row] = await getDb()<CharacterRow>('novel_characters')
    .insert({
      novel_id: input.novel_id,
      name: input.name,
      aliases: input.aliases ?? [],
      description: input.description ?? '',
      personality: input.personality ?? '',
      relationships: serializeCharacterRelationships(input.relationships) as unknown as CharacterRow['relationships'],
      arc_summary: input.arc_summary ?? '',
      first_appear: input.first_appear ?? null,
      last_appear: input.last_appear ?? null,
      status: input.status ?? 'unknown',
      extra_profile: serializeCharacterExtraProfile(input.extra_profile) as unknown as CharacterRow['extra_profile'],
      field_locks: serializeCharacterFieldLocks(input.field_locks) as unknown as CharacterRow['field_locks'],
      auto_extracted: input.auto_extracted ?? false,
      is_confirmed: input.is_confirmed ?? true,
    })
    .returning('*')

  return row
}

export async function updateCharacter(id: string, patch: Record<string, unknown>) {
  const normalizedPatch = { ...patch }
  if (Array.isArray(normalizedPatch.relationships)) {
    normalizedPatch.relationships = serializeCharacterRelationships(
      normalizedPatch.relationships as Array<{ target: string; relation: string; detail?: string }>,
    )
  }
  if (normalizedPatch.extra_profile && typeof normalizedPatch.extra_profile === 'object') {
    normalizedPatch.extra_profile = serializeCharacterExtraProfile(
      normalizedPatch.extra_profile as Record<string, string>,
    )
  }
  if (normalizedPatch.field_locks && typeof normalizedPatch.field_locks === 'object') {
    normalizedPatch.field_locks = serializeCharacterFieldLocks(
      normalizedPatch.field_locks as Record<string, boolean>,
    )
  }

  const [row] = await getDb()<CharacterRow>('novel_characters')
    .where({ id })
    .update({
      ...normalizedPatch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function deleteCharacter(id: string) {
  await getDb()('novel_characters').where({ id }).delete()
}

export async function listEventsByNovel(novelId: string, confirmed?: boolean) {
  const query = getDb()<NovelEventRow>('novel_events').where({ novel_id: novelId })
  if (confirmed != null) {
    query.andWhere({ is_confirmed: confirmed })
  }
  return query.orderBy([{ column: 'is_confirmed', order: 'desc' }, { column: 'updated_at', order: 'desc' }])
}

export async function findEventById(id: string) {
  return (await getDb()<NovelEventRow>('novel_events').where({ id }).first()) ?? null
}

export async function createEvent(input: Partial<NovelEventRow> & { novel_id: string; title: string }) {
  const [row] = await getDb()<NovelEventRow>('novel_events')
    .insert({
      novel_id: input.novel_id,
      title: input.title,
      keywords: input.keywords ?? [],
      summary: input.summary ?? '',
      source_chapter: input.source_chapter ?? null,
      auto_extracted: input.auto_extracted ?? false,
      confidence: input.confidence ?? 1,
      is_confirmed: input.is_confirmed ?? true,
    })
    .returning('*')

  return row
}

export async function updateEvent(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<NovelEventRow>('novel_events')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function deleteEvent(id: string) {
  await getDb()('novel_events').where({ id }).delete()
}
