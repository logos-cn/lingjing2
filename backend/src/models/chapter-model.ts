import { getDb } from '../database/knex.js'
import type { ChapterMessageRow, ChapterRow, SnapshotRow } from '../types/domain.js'
import { countChineseWords, htmlToPlainText } from '../utils/text.js'

export async function listChaptersByNovel(novelId: string) {
  return getDb()<ChapterRow>('chapters').where({ novel_id: novelId }).orderBy('order_index', 'asc')
}

export async function findChapterById(id: string) {
  return (await getDb()<ChapterRow>('chapters').where({ id }).first()) ?? null
}

export async function findChapterByIdInNovel(id: string, novelId: string) {
  return (await getDb()<ChapterRow>('chapters').where({ id, novel_id: novelId }).first()) ?? null
}

export async function createChapter(input: {
  novel_id: string
  order_index: number
  title: string
  content?: string
  plot_directive?: string
}) {
  const [row] = await getDb()<ChapterRow>('chapters')
    .insert({
      ...input,
      content: input.content ?? '',
      plot_directive: input.plot_directive ?? '',
      word_count: input.content ? countChineseWords(htmlToPlainText(input.content)) : 0,
      status: 'outline',
    })
    .returning('*')

  return row
}

export async function updateChapter(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<ChapterRow>('chapters')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function deleteChapter(id: string) {
  await getDb()('chapters').where({ id }).delete()
}

export async function createSnapshot(input: {
  chapter_id: string
  content: string
  trigger_type: 'before_ai_edit' | 'manual_save' | 'auto_save'
}) {
  const [row] = await getDb()<SnapshotRow>('snapshots').insert(input).returning('*')
  return row
}

export async function listSnapshotsByChapter(chapterId: string) {
  return getDb()<SnapshotRow>('snapshots').where({ chapter_id: chapterId }).orderBy('created_at', 'desc')
}

export async function findSnapshotById(id: string) {
  return (await getDb()<SnapshotRow>('snapshots').where({ id }).first()) ?? null
}

export async function listMessagesByChapter(chapterId: string) {
  return getDb()<ChapterMessageRow>('chapter_messages')
    .where({ chapter_id: chapterId })
    .orderBy('order_index', 'asc')
}

export async function getNextMessageOrder(chapterId: string) {
  const result = await getDb()<ChapterMessageRow>('chapter_messages')
    .where({ chapter_id: chapterId })
    .max<{ max?: string | number }>('order_index as max')
    .first()

  return Number(result?.max ?? 0) + 1
}

export async function createChapterMessage(input: {
  chapter_id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  reasoning?: string | null
  tokens_used?: number
  order_index: number
}) {
  const [row] = await getDb()<ChapterMessageRow>('chapter_messages')
    .insert({
      ...input,
      reasoning: input.reasoning ?? null,
      tokens_used: input.tokens_used ?? 0,
    })
    .returning('*')

  return row
}
