import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  createChapterMock,
  createSnapshotMock,
  deleteChapterMock,
  extractionTriggerMock,
  findChapterByIdInNovelMock,
  findChapterByIdMock,
  findNovelByIdForUserMock,
  findSnapshotByIdMock,
  listChaptersByNovelMock,
  listSnapshotsByChapterMock,
  updateChapterMock,
} = vi.hoisted(() => ({
  createChapterMock: vi.fn(),
  createSnapshotMock: vi.fn(),
  deleteChapterMock: vi.fn(),
  extractionTriggerMock: vi.fn(),
  findChapterByIdInNovelMock: vi.fn(),
  findChapterByIdMock: vi.fn(),
  findNovelByIdForUserMock: vi.fn(),
  findSnapshotByIdMock: vi.fn(),
  listChaptersByNovelMock: vi.fn(),
  listSnapshotsByChapterMock: vi.fn(),
  updateChapterMock: vi.fn(),
}))

vi.mock('../models/chapter-model.js', () => ({
  createChapter: createChapterMock,
  createSnapshot: createSnapshotMock,
  deleteChapter: deleteChapterMock,
  findChapterById: findChapterByIdMock,
  findChapterByIdInNovel: findChapterByIdInNovelMock,
  findSnapshotById: findSnapshotByIdMock,
  listChaptersByNovel: listChaptersByNovelMock,
  listSnapshotsByChapter: listSnapshotsByChapterMock,
  updateChapter: updateChapterMock,
}))

vi.mock('../models/novel-model.js', () => ({
  findNovelByIdForUser: findNovelByIdForUserMock,
}))

vi.mock('../services/extraction-service.js', () => ({
  extractionService: {
    trigger: extractionTriggerMock,
  },
}))

import { chapterService } from '../services/chapter-service.js'

function buildChapterRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    novel_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    order_index: 1,
    title: '第一章',
    content: '<p>上一章正文</p>',
    plot_directive: '',
    word_count: 5,
    status: 'draft',
    generation_log: null,
    created_at: '2026-04-27T00:00:00.000Z',
    updated_at: '2026-04-27T00:00:00.000Z',
    ...overrides,
  }
}

describe('chapter service', () => {
  beforeEach(() => {
    createChapterMock.mockReset()
    createSnapshotMock.mockReset()
    deleteChapterMock.mockReset()
    extractionTriggerMock.mockReset()
    findChapterByIdInNovelMock.mockReset()
    findChapterByIdMock.mockReset()
    findNovelByIdForUserMock.mockReset()
    findSnapshotByIdMock.mockReset()
    listChaptersByNovelMock.mockReset()
    listSnapshotsByChapterMock.mockReset()
    updateChapterMock.mockReset()

    findNovelByIdForUserMock.mockResolvedValue({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      user_id: 'user-1',
      title: '测试小说',
    })
  })

  it('triggers extraction for the previous chapter only when a new chapter is created', async () => {
    listChaptersByNovelMock.mockResolvedValue([
      buildChapterRow({
        id: '22222222-2222-4222-8222-222222222222',
        title: '第一章',
        order_index: 1,
      }),
    ])
    createChapterMock.mockResolvedValue(
      buildChapterRow({
        id: '33333333-3333-4333-8333-333333333333',
        title: '第二章',
        order_index: 2,
        content: '',
        word_count: 0,
        status: 'outline',
      }),
    )

    const chapter = await chapterService.create('user-1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', {
      title: '第二章',
    })

    expect(createChapterMock).toHaveBeenCalledWith({
      novel_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      order_index: 2,
      title: '第二章',
      plot_directive: '',
    })
    expect(extractionTriggerMock).toHaveBeenCalledWith(
      'user-1',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '22222222-2222-4222-8222-222222222222',
      'manual',
    )
    expect(chapter.title).toBe('第二章')
  })

  it('skips deferred extraction when the previous chapter has no visible content', async () => {
    listChaptersByNovelMock.mockResolvedValue([
      buildChapterRow({
        id: '22222222-2222-4222-8222-222222222222',
        content: '',
      }),
    ])
    createChapterMock.mockResolvedValue(
      buildChapterRow({
        id: '33333333-3333-4333-8333-333333333333',
        title: '第二章',
        order_index: 2,
        content: '',
        word_count: 0,
        status: 'outline',
      }),
    )

    await chapterService.create('user-1', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', {
      title: '第二章',
    })

    expect(extractionTriggerMock).not.toHaveBeenCalled()
  })

  it('does not trigger extraction immediately when saving chapter content', async () => {
    findChapterByIdInNovelMock.mockResolvedValue(
      buildChapterRow({
        id: '22222222-2222-4222-8222-222222222222',
        content: '<p>旧内容</p>',
      }),
    )
    updateChapterMock.mockResolvedValue(
      buildChapterRow({
        id: '22222222-2222-4222-8222-222222222222',
        content: '<p>新内容</p>',
      }),
    )

    const updated = await chapterService.update(
      'user-1',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      '22222222-2222-4222-8222-222222222222',
      {
        content: '<p>新内容</p>',
        triggerType: 'manual_save',
      },
    )

    expect(createSnapshotMock).toHaveBeenCalledTimes(1)
    expect(extractionTriggerMock).not.toHaveBeenCalled()
    expect(updated.content).toBe('<p>新内容</p>')
  })
})
