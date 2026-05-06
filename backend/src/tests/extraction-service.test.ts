import { describe, expect, it, vi, beforeEach } from 'vitest'

// Hoist mocks before any imports
const {
  createExtractionJobMock,
  findActiveExtractionJobByChapterMock,
  findLatestCompletedExtractionJobByChapterMock,
  findExtractionChangeByIdMock,
  findChangeByIdInNovelMock,
  updateExtractionChangeMock,
  findNovelByIdForUserMock,
} = vi.hoisted(() => ({
  createExtractionJobMock: vi.fn(),
  findActiveExtractionJobByChapterMock: vi.fn(),
  findLatestCompletedExtractionJobByChapterMock: vi.fn(),
  findExtractionChangeByIdMock: vi.fn(),
  findChangeByIdInNovelMock: vi.fn(),
  updateExtractionChangeMock: vi.fn(),
  findNovelByIdForUserMock: vi.fn(),
}))

vi.mock('../models/extraction-model.js', () => ({
  createExtractionJob: createExtractionJobMock,
  findActiveExtractionJobByChapter: findActiveExtractionJobByChapterMock,
  findLatestCompletedExtractionJobByChapter: findLatestCompletedExtractionJobByChapterMock,
  findExtractionChangeById: findExtractionChangeByIdMock,
  findChangeByIdInNovel: findChangeByIdInNovelMock,
  updateExtractionChange: updateExtractionChangeMock,
  listActiveExtractionJobsByUser: vi.fn().mockResolvedValue([]),
  listCompletedExtractionJobsByNovel: vi.fn().mockResolvedValue([]),
  listExtractionChangesByNovel: vi.fn().mockResolvedValue([]),
  listExtractionChangesByJobIds: vi.fn().mockResolvedValue([]),
  listPendingExtractionChangesByNovel: vi.fn().mockResolvedValue([]),
  listExtractionJobsByNovel: vi.fn().mockResolvedValue([]),
  findExtractionJobById: vi.fn().mockResolvedValue(null),
  updateExtractionJob: vi.fn().mockResolvedValue(null),
}))

vi.mock('../models/chapter-model.js', () => ({
  listChaptersByNovel: vi.fn().mockResolvedValue([]),
}))

vi.mock('../models/novel-model.js', () => ({
  findNovelByIdForUser: findNovelByIdForUserMock,
  findNovelById: vi.fn().mockResolvedValue(null),
}))

vi.mock('../models/library-model.js', () => ({
  createEvent: vi.fn(),
  createCharacter: vi.fn(),
  createWorldEntry: vi.fn(),
  findEventById: vi.fn(),
  findCharacterById: vi.fn(),
  findWorldEntryById: vi.fn(),
  listEventsByNovel: vi.fn().mockResolvedValue([]),
  listCharactersByNovel: vi.fn().mockResolvedValue([]),
  listWorldEntriesByNovel: vi.fn().mockResolvedValue([]),
  updateEvent: vi.fn(),
  updateCharacter: vi.fn(),
  updateWorldEntry: vi.fn(),
}))

vi.mock('../services/chapter-service.js', () => ({
  chapterService: {
    getById: vi.fn().mockResolvedValue({
      id: 'chapter-1',
      novel_id: 'novel-1',
      title: 'Chapter 1',
      content: '<p>Some content here for testing extraction.</p>',
      plot_directive: 'Test directive',
      updated_at: new Date(),
    }),
  },
}))

vi.mock('../services/queue-service.js', () => ({
  enqueueExtraction: vi.fn(),
  registerExtractionProcessor: vi.fn(),
}))

vi.mock('../services/ai-task-service.js', () => ({
  aiTaskService: {
    registerExtractionTask: vi.fn(),
    setExtractionStage: vi.fn(),
    appendExtractionPreview: vi.fn(),
    completeExtractionTask: vi.fn(),
    failExtractionTask: vi.fn(),
    getTask: vi.fn().mockReturnValue(null),
    listActiveTasksForUser: vi.fn().mockReturnValue([]),
  },
}))

vi.mock('../services/platform-key-service.js', () => ({
  platformKeyService: {
    resolveCredential: vi.fn().mockResolvedValue({
      source: 'mock',
      apiBase: 'http://localhost:8080',
      apiKey: 'sk-test',
      model: 'mock-model',
      platformKeyId: null,
    }),
    markUsage: vi.fn(),
    markError: vi.fn(),
    encryptForStorage: vi.fn().mockReturnValue('encrypted'),
    testConnection: vi.fn(),
  },
}))

vi.mock('../services/usage-service.js', () => ({
  usageService: {
    assertWithinDailyLimit: vi.fn().mockResolvedValue({
      user: { id: 'user-1', daily_token_limit: 100000 },
      usedTokens: 0,
      remainingTokens: 100000,
      allowedOutputTokens: 12000,
      _lockKey: 12345,
    }),
    releaseQuotaLock: vi.fn(),
    log: vi.fn(),
    applyCurrentDailyUsageToUsers: vi.fn().mockImplementation((users) => users),
    applyCurrentDailyUsage: vi.fn().mockImplementation((user) => user),
  },
  evaluateDailyQuota: vi.fn().mockReturnValue({ allowed: true }),
  getCurrentDayWindow: vi.fn().mockReturnValue({ start: new Date(), end: new Date() }),
}))

import { extractionService } from '../services/extraction-service.js'

describe('extraction service', () => {
  const userId = 'user-1'
  const novelId = 'novel-1'
  const chapterId = 'chapter-1'

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('trigger (single chapter)', () => {
    it('returns existing active job if one exists for the chapter', async () => {
      const existingJob = {
        id: 'job-existing',
        novel_id: novelId,
        chapter_id: chapterId,
        status: 'queued',
        trigger_type: 'auto_save',
        result: null,
        error_message: null,
        tokens_used: 0,
        created_at: new Date(),
        updated_at: new Date(),
      }

      findNovelByIdForUserMock.mockResolvedValue({
        id: novelId,
        user_id: userId,
        title: 'Test Novel',
        description: '',
        style_guide: '',
        preset_id: null,
        word_count_target: 5000,
        status: 'drafting',
        character_template: [],
        created_at: new Date(),
        updated_at: new Date(),
      })
      findActiveExtractionJobByChapterMock.mockResolvedValue(existingJob)

      const result = await extractionService.trigger(userId, novelId, chapterId, 'auto_save')

      expect(result.id).toBe('job-existing')
    })

    it('returns latest completed job if chapter has not changed', async () => {
      const completedAt = new Date(Date.now() + 10000) // after chapter update
      const completedJob = {
        id: 'job-completed',
        novel_id: novelId,
        chapter_id: chapterId,
        status: 'completed',
        trigger_type: 'auto_save',
        result: { characters: [], worldEntries: [], events: [], changesCreated: 0 },
        error_message: null,
        tokens_used: 100,
        created_at: new Date(),
        updated_at: completedAt,
      }

      findNovelByIdForUserMock.mockResolvedValue({
        id: novelId,
        user_id: userId,
        title: 'Test Novel',
        description: '',
        style_guide: '',
        preset_id: null,
        word_count_target: 5000,
        status: 'drafting',
        character_template: [],
        created_at: new Date(),
        updated_at: new Date(),
      })
      findActiveExtractionJobByChapterMock.mockResolvedValue(null)
      findLatestCompletedExtractionJobByChapterMock.mockResolvedValue(completedJob)

      const result = await extractionService.trigger(userId, novelId, chapterId, 'auto_save')

      expect(result.id).toBe('job-completed')
      expect(result.status).toBe('completed')
    })

    it('creates a new job when no active or fresh completed job exists', async () => {
      const newJob = {
        id: 'job-new',
        novel_id: novelId,
        chapter_id: chapterId,
        status: 'queued',
        trigger_type: 'manual',
        result: null,
        error_message: null,
        tokens_used: 0,
        created_at: new Date(),
        updated_at: new Date(),
      }

      findNovelByIdForUserMock.mockResolvedValue({
        id: novelId,
        user_id: userId,
        title: 'Test Novel',
        description: '',
        style_guide: '',
        preset_id: null,
        word_count_target: 5000,
        status: 'drafting',
        character_template: [],
        created_at: new Date(),
        updated_at: new Date(),
      })
      findActiveExtractionJobByChapterMock.mockResolvedValue(null)
      findLatestCompletedExtractionJobByChapterMock.mockResolvedValue(null)
      createExtractionJobMock.mockResolvedValue(newJob)

      const result = await extractionService.trigger(userId, novelId, chapterId, 'manual')

      expect(result.id).toBe('job-new')
      expect(result.status).toBe('queued')
      expect(result.triggerType).toBe('manual')
    })

    it('throws when novel does not exist', async () => {
      findNovelByIdForUserMock.mockResolvedValue(null)

      await expect(
        extractionService.trigger(userId, novelId, chapterId, 'auto_save'),
      ).rejects.toThrow('小说不存在')
    })
  })

  describe('accept', () => {
    it('accepts a pending change', async () => {
      const change = {
        id: 'change-1',
        job_id: 'job-1',
        entity_type: 'character' as const,
        change_type: 'create' as const,
        entity_id: null,
        proposed_data: {
          name: 'New Character',
          description: 'A test character',
          personality: 'Brave',
          sourceChapter: chapterId,
        },
        status: 'pending' as const,
        created_at: new Date(),
        updated_at: new Date(),
      }

      const updated = { ...change, status: 'accepted' as const }

      findNovelByIdForUserMock.mockResolvedValue({
        id: novelId,
        user_id: userId,
        title: 'Test Novel',
        description: '',
        style_guide: '',
        preset_id: null,
        word_count_target: 5000,
        status: 'drafting',
        character_template: [],
        created_at: new Date(),
        updated_at: new Date(),
      })
      findChangeByIdInNovelMock.mockResolvedValue(change)
      updateExtractionChangeMock.mockResolvedValue(updated)

      const result = await extractionService.accept(userId, novelId, 'change-1')

      expect(result.status).toBe('accepted')
    })

    it('throws when change not found', async () => {
      findNovelByIdForUserMock.mockResolvedValue({
        id: novelId,
        user_id: userId,
        title: 'Test Novel',
        description: '',
        style_guide: '',
        preset_id: null,
        word_count_target: 5000,
        status: 'drafting',
        character_template: [],
        created_at: new Date(),
        updated_at: new Date(),
      })
      findChangeByIdInNovelMock.mockResolvedValue(null)

      await expect(
        extractionService.accept(userId, novelId, 'change-nonexistent'),
      ).rejects.toThrow('抽取变更不存在')
    })
  })

  describe('reject', () => {
    it('rejects a pending change', async () => {
      const change = {
        id: 'change-1',
        job_id: 'job-1',
        entity_type: 'world_entry' as const,
        change_type: 'create' as const,
        entity_id: null,
        proposed_data: { name: 'New Entry', content: 'Test' },
        status: 'pending' as const,
        created_at: new Date(),
        updated_at: new Date(),
      }

      const updated = { ...change, status: 'rejected' as const }

      findNovelByIdForUserMock.mockResolvedValue({
        id: novelId,
        user_id: userId,
        title: 'Test Novel',
        description: '',
        style_guide: '',
        preset_id: null,
        word_count_target: 5000,
        status: 'drafting',
        character_template: [],
        created_at: new Date(),
        updated_at: new Date(),
      })
      findChangeByIdInNovelMock.mockResolvedValue(change)
      updateExtractionChangeMock.mockResolvedValue(updated)

      const result = await extractionService.reject(userId, novelId, 'change-1')

      expect(result.status).toBe('rejected')
    })
  })

  describe('listActiveJobs', () => {
    it('returns empty list when no active jobs', async () => {
      const result = await extractionService.listActiveJobs(userId)

      expect(result).toEqual([])
    })
  })
})
