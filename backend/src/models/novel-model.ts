import { getDb } from '../database/knex.js'
import type { NovelRow } from '../types/domain.js'

export async function createNovel(input: {
  user_id: string
  title: string
  description: string
  style_guide: string
  preset_id: string | null
  word_count_target: number
}) {
  const [row] = await getDb()<NovelRow>('novels')
    .insert({
      ...input,
      status: 'drafting',
    })
    .returning('*')

  return row
}

export async function listNovelsByUser(userId: string) {
  return getDb()<NovelRow>('novels').where({ user_id: userId }).orderBy('updated_at', 'desc')
}

export async function findNovelById(id: string) {
  return (await getDb()<NovelRow>('novels').where({ id }).first()) ?? null
}

export async function findNovelByIdForUser(id: string, userId: string) {
  return (await getDb()<NovelRow>('novels').where({ id, user_id: userId }).first()) ?? null
}

export async function updateNovel(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<NovelRow>('novels')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function deleteNovel(id: string) {
  await getDb()('novels').where({ id }).delete()
}
