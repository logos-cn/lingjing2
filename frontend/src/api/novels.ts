import type {
  Chapter,
  BackgroundAiJob,
  Character,
  ExtractionChange,
  ExtractionJob,
  ManualExtractionResult,
  NovelEvent,
  Novel,
  ProjectImportRequest,
  ProjectImportResult,
  Snapshot,
  StyleGuideExtractionResult,
  WorldEntry,
  WorldbookAssistantResult,
} from '../types/models'
import { http } from './http'

export async function listNovels() {
  const { data } = await http.get<Novel[]>('/api/novels')
  return data
}

export async function createNovel(payload: {
  title: string
  description?: string
  presetId?: string | null
  wordCountTarget?: number
}) {
  const { data } = await http.post<{ novel: Novel; firstChapter: Chapter }>('/api/novels', payload)
  return data
}

export async function getNovel(id: string) {
  const { data } = await http.get<{ novel: Novel; chapters: Chapter[] }>(`/api/novels/${id}`)
  return data
}

export async function updateNovel(id: string, payload: Partial<Novel>) {
  const { data } = await http.put<Novel>(`/api/novels/${id}`, payload)
  return data
}

export async function extractNovelStyleGuide(id: string) {
  const { data } = await http.post<StyleGuideExtractionResult>(`/api/novels/${id}/style-guide/extract`)
  return data
}

export async function archiveNovel(id: string) {
  const { data } = await http.put<Novel>(`/api/novels/${id}/archive`)
  return data
}

export async function deleteNovel(id: string) {
  await http.delete(`/api/novels/${id}`)
}

export async function importNovelData(id: string, payload: ProjectImportRequest) {
  const { data } = await http.post<ProjectImportResult>(`/api/novels/${id}/import`, payload)
  return data
}

export async function listChapters(novelId: string) {
  const { data } = await http.get<Chapter[]>(`/api/novels/${novelId}/chapters`)
  return data
}

export async function createChapter(novelId: string, payload: { title: string; plotDirective?: string }) {
  const { data } = await http.post<Chapter>(`/api/novels/${novelId}/chapters`, payload)
  return data
}

export async function getChapter(novelId: string, chapterId: string) {
  const { data } = await http.get<Chapter>(`/api/novels/${novelId}/chapters/${chapterId}`)
  return data
}

export async function updateChapter(
  novelId: string,
  chapterId: string,
  payload: Partial<Chapter> & {
    triggerType?: 'manual_save' | 'auto_save'
  },
) {
  const { data } = await http.put<Chapter>(`/api/novels/${novelId}/chapters/${chapterId}`, payload)
  return data
}

export async function deleteChapter(novelId: string, chapterId: string) {
  await http.delete(`/api/novels/${novelId}/chapters/${chapterId}`)
}

export async function reorderChapters(novelId: string, orderedIds: string[]) {
  const { data } = await http.put<Chapter[]>(`/api/novels/${novelId}/chapters/reorder`, { orderedIds })
  return data
}

export async function getChapterHistory(novelId: string, chapterId: string) {
  const { data } = await http.get<Snapshot[]>(`/api/novels/${novelId}/chapters/${chapterId}/history`)
  return data
}

export async function restoreSnapshot(novelId: string, chapterId: string, snapshotId: string) {
  const { data } = await http.post<Chapter>(`/api/novels/${novelId}/chapters/${chapterId}/restore`, { snapshotId })
  return data
}

export async function listWorldEntries(novelId: string) {
  const { data } = await http.get<WorldEntry[]>(`/api/novels/${novelId}/worldbook`)
  return data
}

export async function listWorldEntriesWithFilters(
  novelId: string,
  filters?: {
    confirmed?: boolean
    category?: string
  },
) {
  const { data } = await http.get<WorldEntry[]>(`/api/novels/${novelId}/worldbook`, {
    params: {
      ...(filters?.confirmed == null ? {} : { confirmed: String(filters.confirmed) }),
      ...(filters?.category ? { category: filters.category } : {}),
    },
  })
  return data
}

export async function createWorldEntry(novelId: string, payload: Partial<WorldEntry> & { category: string; name: string }) {
  const { data } = await http.post<WorldEntry>(`/api/novels/${novelId}/worldbook`, payload)
  return data
}

export async function updateWorldEntry(novelId: string, entryId: string, payload: Partial<WorldEntry>) {
  const { data } = await http.put<WorldEntry>(`/api/novels/${novelId}/worldbook/${entryId}`, payload)
  return data
}

export async function deleteWorldEntry(novelId: string, entryId: string) {
  await http.delete(`/api/novels/${novelId}/worldbook/${entryId}`)
}

export async function confirmWorldEntry(novelId: string, entryId: string) {
  const { data } = await http.put<WorldEntry>(`/api/novels/${novelId}/worldbook/${entryId}/confirm`)
  return data
}

export async function listCharacters(novelId: string) {
  const { data } = await http.get<Character[]>(`/api/novels/${novelId}/characters`)
  return data
}

export async function createCharacter(novelId: string, payload: Partial<Character> & { name: string }) {
  const { data } = await http.post<Character>(`/api/novels/${novelId}/characters`, payload)
  return data
}

export async function updateCharacter(novelId: string, characterId: string, payload: Partial<Character>) {
  const { data } = await http.put<Character>(`/api/novels/${novelId}/characters/${characterId}`, payload)
  return data
}

export async function deleteCharacter(novelId: string, characterId: string) {
  await http.delete(`/api/novels/${novelId}/characters/${characterId}`)
}

export async function confirmCharacter(novelId: string, characterId: string) {
  const { data } = await http.put<Character>(`/api/novels/${novelId}/characters/${characterId}/confirm`)
  return data
}

export async function fetchRelationships(novelId: string) {
  const { data } = await http.get<Array<{ id: string; name: string; relationships: Character['relationships'] }>>(
    `/api/novels/${novelId}/characters/relationships`,
  )
  return data
}

export async function listEvents(
  novelId: string,
  filters?: {
    confirmed?: boolean
  },
) {
  const { data } = await http.get<NovelEvent[]>(`/api/novels/${novelId}/events`, {
    params: {
      ...(filters?.confirmed == null ? {} : { confirmed: String(filters.confirmed) }),
    },
  })
  return data
}

export async function createEvent(
  novelId: string,
  payload: {
    title: string
    summary?: string
    keywords?: string[]
  },
) {
  const { data } = await http.post<NovelEvent>(`/api/novels/${novelId}/events`, payload)
  return data
}

export async function updateEvent(novelId: string, eventId: string, payload: Partial<NovelEvent>) {
  const { data } = await http.put<NovelEvent>(`/api/novels/${novelId}/events/${eventId}`, payload)
  return data
}

export async function deleteEvent(novelId: string, eventId: string) {
  await http.delete(`/api/novels/${novelId}/events/${eventId}`)
}

export async function confirmEvent(novelId: string, eventId: string) {
  const { data } = await http.put<NovelEvent>(`/api/novels/${novelId}/events/${eventId}/confirm`)
  return data
}

export async function triggerExtraction(novelId: string, payload: { chapterId: string; triggerType?: string }) {
  const { data } = await http.post<ExtractionJob>(`/api/novels/${novelId}/extraction/trigger`, payload)
  return data
}

export async function runManualExtraction(
  novelId: string,
  payload: {
    entityType: 'character' | 'world_entry' | 'event'
  },
) {
  const { data } = await http.post<ManualExtractionResult>(`/api/novels/${novelId}/extraction/manual-run`, payload)
  return data
}

export async function listActiveBackgroundJobs() {
  const { data } = await http.get<BackgroundAiJob[]>('/api/extraction/active')
  return data
}

export async function listExtractionJobs(novelId: string) {
  const { data } = await http.get<ExtractionJob[]>(`/api/novels/${novelId}/extraction/jobs`)
  return data
}

export async function listExtractionChanges(novelId: string) {
  const { data } = await http.get<ExtractionChange[]>(`/api/novels/${novelId}/extraction/changes`)
  return data
}

export async function acceptExtractionChange(novelId: string, changeId: string, overrides?: Record<string, unknown>) {
  const { data } = await http.put<ExtractionChange>(`/api/novels/${novelId}/extraction/changes/${changeId}/accept`, {
    overrides,
  })
  return data
}

export async function rejectExtractionChange(novelId: string, changeId: string) {
  const { data } = await http.put<ExtractionChange>(`/api/novels/${novelId}/extraction/changes/${changeId}/reject`)
  return data
}

export async function batchAcceptExtraction(novelId: string, changeIds: string[]) {
  const { data } = await http.put<ExtractionChange[]>(`/api/novels/${novelId}/extraction/batch-accept`, { changeIds })
  return data
}

export async function batchRejectExtraction(novelId: string, changeIds: string[]) {
  const { data } = await http.put<ExtractionChange[]>(`/api/novels/${novelId}/extraction/batch-reject`, { changeIds })
  return data
}

export async function askWorldbookAssistant(novelId: string, payload: { message: string }) {
  const { data } = await http.post<WorldbookAssistantResult>(`/api/novels/${novelId}/worldbook/assist`, payload)
  return data
}

export function getExportDocxUrl(novelId: string): string {
  return `/api/novels/${novelId}/export/docx`
}
