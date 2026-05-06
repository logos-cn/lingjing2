import { getDb } from '../database/knex.js'
import type { ExtractionChangeRow, ExtractionJobRow } from '../types/domain.js'

interface ActiveExtractionJobRow extends ExtractionJobRow {
  novel_title: string
  chapter_title: string
}

export async function createExtractionJob(input: {
  novel_id: string
  chapter_id: string
  trigger_type: 'auto_save' | 'manual' | 'generation_accept'
}) {
  const [row] = await getDb()<ExtractionJobRow>('extraction_jobs')
    .insert({
      ...input,
      status: 'queued',
    })
    .returning('*')

  return row
}

export async function updateExtractionJob(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<ExtractionJobRow>('extraction_jobs')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function findExtractionJobById(id: string) {
  return (await getDb()<ExtractionJobRow>('extraction_jobs').where({ id }).first()) ?? null
}

export async function listExtractionJobsByNovel(novelId: string) {
  return getDb()<ExtractionJobRow>('extraction_jobs').where({ novel_id: novelId }).orderBy('created_at', 'desc')
}

export async function listCompletedExtractionJobsByNovel(novelId: string) {
  return getDb()<ExtractionJobRow>('extraction_jobs')
    .where({ novel_id: novelId, status: 'completed' })
    .orderBy([{ column: 'chapter_id', order: 'asc' }, { column: 'updated_at', order: 'desc' }])
}

export async function findLatestCompletedExtractionJobByChapter(chapterId: string) {
  return (
    (await getDb()<ExtractionJobRow>('extraction_jobs')
      .where({ chapter_id: chapterId, status: 'completed' })
      .orderBy('updated_at', 'desc')
      .first()) ?? null
  )
}

export async function findActiveExtractionJobByChapter(chapterId: string) {
  return (
    (await getDb()<ExtractionJobRow>('extraction_jobs')
      .where({ chapter_id: chapterId })
      .whereIn('status', ['queued', 'processing'])
      .first()) ?? null
  )
}

export async function listActiveExtractionJobsByUser(userId: string) {
  return getDb()<ActiveExtractionJobRow>('extraction_jobs')
    .join('novels', 'novels.id', 'extraction_jobs.novel_id')
    .join('chapters', 'chapters.id', 'extraction_jobs.chapter_id')
    .select('extraction_jobs.*', 'novels.title as novel_title', 'chapters.title as chapter_title')
    .where('novels.user_id', userId)
    .whereIn('extraction_jobs.status', ['queued', 'processing'])
    .orderBy('extraction_jobs.created_at', 'desc')
}

export async function createExtractionChange(input: Omit<ExtractionChangeRow, 'id' | 'created_at' | 'updated_at'>) {
  const [row] = await getDb()<ExtractionChangeRow>('extraction_changes').insert(input).returning('*')
  return row
}

export async function listExtractionChangesByNovel(novelId: string) {
  return getDb()<ExtractionChangeRow>('extraction_changes')
    .join('extraction_jobs', 'extraction_jobs.id', 'extraction_changes.job_id')
    .select('extraction_changes.*')
    .where('extraction_jobs.novel_id', novelId)
    .orderBy('extraction_changes.created_at', 'desc')
}

export async function listExtractionChangesByJobIds(jobIds: string[]) {
  if (jobIds.length === 0) {
    return []
  }

  return getDb()<ExtractionChangeRow>('extraction_changes')
    .whereIn('job_id', jobIds)
    .orderBy('created_at', 'desc')
}

export async function listPendingExtractionChangesByNovel(novelId: string) {
  return getDb()<ExtractionChangeRow>('extraction_changes')
    .join('extraction_jobs', 'extraction_jobs.id', 'extraction_changes.job_id')
    .select('extraction_changes.*')
    .where('extraction_jobs.novel_id', novelId)
    .andWhere('extraction_changes.status', 'pending')
    .orderBy('extraction_changes.created_at', 'desc')
}

export async function findExtractionChangeById(id: string) {
  return (await getDb()<ExtractionChangeRow>('extraction_changes').where({ id }).first()) ?? null
}

export async function findChangeByIdInNovel(changeId: string, novelId: string) {
  const row = await getDb()<ExtractionChangeRow>('extraction_changes')
    .select('extraction_changes.*')
    .join('extraction_jobs', 'extraction_changes.job_id', 'extraction_jobs.id')
    .where('extraction_changes.id', changeId)
    .andWhere('extraction_jobs.novel_id', novelId)
    .first()

  return row ?? null
}

export async function updateExtractionChange(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<ExtractionChangeRow>('extraction_changes')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}
