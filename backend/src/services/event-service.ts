import {
  createEvent,
  deleteEvent,
  findEventById,
  listEventsByNovel,
  updateEvent,
} from '../models/library-model.js'
import { toNovelEventDto } from '../models/mappers.js'
import { findNovelByIdForUser } from '../models/novel-model.js'
import { AppError } from '../utils/errors.js'

async function ensureNovelAccess(userId: string, novelId: string) {
  const novel = await findNovelByIdForUser(novelId, userId)
  if (!novel) {
    throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
  }
  return novel
}

export const eventService = {
  async create(userId: string, novelId: string, input: {
    title: string
    keywords?: string[]
    summary?: string
  }) {
    await ensureNovelAccess(userId, novelId)
    const row = await createEvent({
      novel_id: novelId,
      title: input.title,
      keywords: input.keywords ?? [],
      summary: input.summary ?? '',
      auto_extracted: false,
      is_confirmed: true,
    })
    return toNovelEventDto(row)
  },

  async list(userId: string, novelId: string, confirmed?: boolean) {
    await ensureNovelAccess(userId, novelId)
    const rows = await listEventsByNovel(novelId, confirmed)
    return rows.map(toNovelEventDto)
  },

  async update(
    userId: string,
    novelId: string,
    eventId: string,
    patch: {
      title?: string
      keywords?: string[]
      summary?: string
      is_confirmed?: boolean
    },
  ) {
    await ensureNovelAccess(userId, novelId)
    const row = await findEventById(eventId)
    if (!row || row.novel_id !== novelId) {
      throw new AppError('事件不存在', 404, 'EVENT_NOT_FOUND')
    }

    const updated = await updateEvent(eventId, patch)
    if (!updated) {
      throw new AppError('更新事件失败', 500, 'EVENT_UPDATE_FAILED')
    }
    return toNovelEventDto(updated)
  },

  async remove(userId: string, novelId: string, eventId: string) {
    await ensureNovelAccess(userId, novelId)
    const row = await findEventById(eventId)
    if (!row || row.novel_id !== novelId) {
      throw new AppError('事件不存在', 404, 'EVENT_NOT_FOUND')
    }
    await deleteEvent(eventId)
  },

  async confirm(userId: string, novelId: string, eventId: string) {
    return this.update(userId, novelId, eventId, { is_confirmed: true })
  },
}
