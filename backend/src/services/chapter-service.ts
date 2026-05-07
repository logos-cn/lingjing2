import { getDb } from '../database/knex.js'
import {
  createChapter,
  createSnapshot,
  deleteChapter,
  findChapterById,
  findChapterByIdInNovel,
  findSnapshotById,
  listChaptersByNovel,
  listSnapshotsByChapter,
  updateChapter,
} from '../models/chapter-model.js'
import { toChapterDto, toSnapshotDto } from '../models/mappers.js'
import { findNovelByIdForUser } from '../models/novel-model.js'
import { AppError } from '../utils/errors.js'
import { countChineseWords, htmlToPlainText } from '../utils/text.js'

async function assertNovelOwner(userId: string, novelId: string) {
  const novel = await findNovelByIdForUser(novelId, userId)
  if (!novel) {
    throw new AppError('小说不存在', 404, 'NOVEL_NOT_FOUND')
  }
  return novel
}

export const chapterService = {
  async create(userId: string, novelId: string, input: { title: string; plotDirective?: string }) {
    await assertNovelOwner(userId, novelId)
    const chapters = await listChaptersByNovel(novelId)
    const previousChapter = chapters.at(-1) ?? null
    const chapter = await createChapter({
      novel_id: novelId,
      order_index: chapters.length + 1,
      title: input.title,
      plot_directive: input.plotDirective ?? '',
    })

    if (previousChapter && htmlToPlainText(previousChapter.content).trim()) {
      const { extractionService } = await import('./extraction-service.js')
      await extractionService.trigger(userId, novelId, previousChapter.id, 'manual')
    }

    return toChapterDto(chapter)
  },

  async list(userId: string, novelId: string) {
    await assertNovelOwner(userId, novelId)
    const chapters = await listChaptersByNovel(novelId)
    return chapters.map(toChapterDto)
  },

  async get(userId: string, novelId: string, chapterId: string) {
    await assertNovelOwner(userId, novelId)
    const chapter = await findChapterByIdInNovel(chapterId, novelId)
    if (!chapter) {
      throw new AppError('章节不存在', 404, 'CHAPTER_NOT_FOUND')
    }

    return toChapterDto(chapter)
  },

  async update(
    userId: string,
    novelId: string,
    chapterId: string,
    patch: {
      title?: string
      content?: string
      plotDirective?: string
      status?: 'outline' | 'generating' | 'draft' | 'polished' | 'final'
      triggerType?: 'manual_save' | 'auto_save'
      generationLog?: Record<string, unknown> | null
    },
  ) {
    await assertNovelOwner(userId, novelId)
    const chapter = await findChapterByIdInNovel(chapterId, novelId)
    if (!chapter) {
      throw new AppError('章节不存在', 404, 'CHAPTER_NOT_FOUND')
    }

    const nextContent = patch.content ?? chapter.content
    if (patch.content != null && patch.content !== chapter.content && htmlToPlainText(chapter.content).trim()) {
      await createSnapshot({
        chapter_id: chapter.id,
        content: chapter.content,
        trigger_type: patch.triggerType ?? 'manual_save',
      })
    }

    const updated = await updateChapter(chapterId, {
      title: patch.title ?? chapter.title,
      content: nextContent,
      plot_directive: patch.plotDirective ?? chapter.plot_directive,
      word_count: countChineseWords(nextContent),
      status: patch.status ?? chapter.status,
      generation_log: patch.generationLog ?? chapter.generation_log,
    })

    if (!updated) {
      throw new AppError('更新章节失败', 500, 'CHAPTER_UPDATE_FAILED')
    }

    return toChapterDto(updated)
  },

  async remove(userId: string, novelId: string, chapterId: string) {
    await assertNovelOwner(userId, novelId)
    const chapter = await findChapterByIdInNovel(chapterId, novelId)
    if (!chapter) {
      throw new AppError('章节不存在', 404, 'CHAPTER_NOT_FOUND')
    }

    const chapters = await listChaptersByNovel(novelId)
    if (chapters.length <= 1) {
      throw new AppError('不能删除小说的最后一个章节', 400, 'LAST_CHAPTER')
    }

    await deleteChapter(chapterId)
  },

  async reorder(userId: string, novelId: string, orderedIds: string[]) {
    await assertNovelOwner(userId, novelId)
    const trx = await getDb().transaction()
    try {
      // Phase 1: shift to negative to avoid UNIQUE constraint collisions
      for (const [index, chapterId] of orderedIds.entries()) {
        await trx('chapters')
          .where({ id: chapterId, novel_id: novelId })
          .update({
            order_index: -(index + 1),
            updated_at: trx.fn.now(),
          })
      }
      // Phase 2: assign final positive order_index values
      for (const [index, chapterId] of orderedIds.entries()) {
        await trx('chapters')
          .where({ id: chapterId, novel_id: novelId })
          .update({
            order_index: index + 1,
            updated_at: trx.fn.now(),
          })
      }
      await trx.commit()
    } catch (error) {
      await trx.rollback().catch(() => {})
      throw new AppError(
        `章节重排失败: ${error instanceof Error ? error.message : '未知错误'}。数据已回滚，章节顺序未变更。`,
        500,
        'CHAPTER_REORDER_FAILED',
      )
    }

    const chapters = await listChaptersByNovel(novelId)
    return chapters.map(toChapterDto)
  },

  async history(userId: string, novelId: string, chapterId: string) {
    await assertNovelOwner(userId, novelId)
    const chapter = await findChapterByIdInNovel(chapterId, novelId)
    if (!chapter) {
      throw new AppError('章节不存在', 404, 'CHAPTER_NOT_FOUND')
    }

    const snapshots = await listSnapshotsByChapter(chapterId)
    return snapshots.map(toSnapshotDto)
  },

  async restore(userId: string, novelId: string, chapterId: string, snapshotId: string) {
    await assertNovelOwner(userId, novelId)
    const chapter = await findChapterByIdInNovel(chapterId, novelId)
    if (!chapter) {
      throw new AppError('章节不存在', 404, 'CHAPTER_NOT_FOUND')
    }

    const snapshot = await findSnapshotById(snapshotId)
    if (!snapshot || snapshot.chapter_id !== chapterId) {
      throw new AppError('版本快照不存在', 404, 'SNAPSHOT_NOT_FOUND')
    }

    await createSnapshot({
      chapter_id: chapter.id,
      content: chapter.content,
      trigger_type: 'manual_save',
    })

    const restored = await updateChapter(chapterId, {
      content: snapshot.content,
      word_count: countChineseWords(snapshot.content),
      status: 'draft',
    })

    if (!restored) {
      throw new AppError('恢复章节失败', 500, 'CHAPTER_RESTORE_FAILED')
    }

    return toChapterDto(restored)
  },

  async getById(chapterId: string) {
    const chapter = await findChapterById(chapterId)
    if (!chapter) {
      throw new AppError('章节不存在', 404, 'CHAPTER_NOT_FOUND')
    }
    return chapter
  },
}
