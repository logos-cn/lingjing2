import Fastify from 'fastify'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { worldbookListMock, eventListMock, aiStreamActionMock, extractionActiveJobsMock, styleGuideExtractMock } = vi.hoisted(() => ({
  worldbookListMock: vi.fn(),
  eventListMock: vi.fn(),
  aiStreamActionMock: vi.fn(),
  extractionActiveJobsMock: vi.fn(),
  styleGuideExtractMock: vi.fn(),
}))

vi.mock('../middlewares/auth.js', () => ({
  requireAuth: async (request: { authUser?: unknown }) => {
    request.authUser = {
      sub: 'user-1',
      username: 'tester',
      role: 'user',
    }
  },
}))

vi.mock('../services/worldbook-service.js', () => ({
  worldbookService: {
    create: vi.fn(),
    list: worldbookListMock,
    update: vi.fn(),
    remove: vi.fn(),
    confirm: vi.fn(),
  },
}))

vi.mock('../services/event-service.js', () => ({
  eventService: {
    create: vi.fn(),
    list: eventListMock,
    update: vi.fn(),
    remove: vi.fn(),
    confirm: vi.fn(),
  },
}))

vi.mock('../services/ai-provider-service.js', () => ({
  aiProviderService: {
    streamAction: aiStreamActionMock,
  },
}))

vi.mock('../services/style-guide-service.js', () => ({
  styleGuideService: {
    extract: styleGuideExtractMock,
  },
}))

vi.mock('../services/extraction-service.js', () => ({
  extractionService: {
    listActiveJobs: extractionActiveJobsMock,
    trigger: vi.fn(),
    listJobs: vi.fn(),
    listChanges: vi.fn(),
    accept: vi.fn(),
    reject: vi.fn(),
    batchUpdate: vi.fn(),
  },
}))

import { registerNovelRoutes } from '../routes/novels.js'

describe('novel routes integration', () => {
  let app: ReturnType<typeof Fastify>

  beforeEach(async () => {
    worldbookListMock.mockReset()
    eventListMock.mockReset()
    aiStreamActionMock.mockReset()
    extractionActiveJobsMock.mockReset()
    styleGuideExtractMock.mockReset()
    app = Fastify()
    await registerNovelRoutes(app)
    await app.ready()
  })

  afterEach(async () => {
    await app.close()
  })

  it('parses worldbook category filters through the real route/controller stack', async () => {
    const novelId = '11111111-1111-4111-8111-111111111111'
    worldbookListMock.mockResolvedValue([
      {
        id: 'entry-1',
        novelId,
        category: 'location',
        name: '北栈城',
        keywords: ['边城'],
        content: '北境边关城池。',
        sourceChapter: null,
        autoExtracted: false,
        confidence: 1,
        isConfirmed: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ])

    const response = await app.inject({
      method: 'GET',
      url: `/api/novels/${novelId}/worldbook?category=location&confirmed=true`,
    })

    expect(response.statusCode).toBe(200)
    expect(worldbookListMock).toHaveBeenCalledWith('user-1', novelId, {
      confirmed: true,
      category: 'location',
    })
    expect(response.json()).toHaveLength(1)
  })

  it('parses event confirmed filters through the real route/controller stack', async () => {
    const novelId = '11111111-1111-4111-8111-111111111111'
    eventListMock.mockResolvedValue([
      {
        id: 'entry-1',
        novelId,
        title: '北栈城夜袭',
        keywords: ['夜袭'],
        summary: '敌军夜袭北栈城。',
        sourceChapter: null,
        autoExtracted: true,
        confidence: 0.8,
        isConfirmed: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ])

    const response = await app.inject({
      method: 'GET',
      url: `/api/novels/${novelId}/events?confirmed=true`,
    })

    expect(response.statusCode).toBe(200)
    expect(eventListMock).toHaveBeenCalledWith('user-1', novelId, true)
    expect(response.json()).toHaveLength(1)
  })

  it('passes currentContentHtml through the AI SSE route and returns stream events', async () => {
    const novelId = '11111111-1111-4111-8111-111111111111'
    const chapterId = '22222222-2222-4222-8222-222222222222'

    aiStreamActionMock.mockImplementation(async (_userId, _authorName, input, _signal, callbacks) => {
      expect(input.currentContent).toBe('旧正文')
      expect(input.currentContentHtml).toBe('<p>旧正文</p>')

      await callbacks.onToken({ text: '新段落。' })
      await callbacks.onDone({
        chapterId,
        snapshotId: null,
        usage: {
          inputTokens: 10,
          outputTokens: 6,
          totalTokens: 16,
          durationMs: 12,
          model: 'mock-model',
          apiKeySource: 'mock',
          platformKeyId: null,
        },
        helperDiagnostics: [
          {
            scriptId: 'helper-1',
            scriptName: '压缩相邻消息',
            error: '检测到模块脚本，已改用灵境内置兼容层执行。',
            level: 'info',
          },
        ],
      })
    })

    const response = await app.inject({
      method: 'POST',
      url: `/api/novels/${novelId}/chapters/${chapterId}/generate-chapter`,
      payload: {
        currentContent: '旧正文',
        currentContentHtml: '<p>旧正文</p>',
      },
    })

    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toContain('text/event-stream')
    expect(aiStreamActionMock).toHaveBeenCalledTimes(1)
    expect(response.body).toContain('event: token')
    expect(response.body).toContain('event: done')
    expect(response.body).toContain('新段落。')
    expect(response.body).toContain('helperDiagnostics')
  })

  it('runs style guide extraction through the real route/controller stack', async () => {
    const novelId = '11111111-1111-4111-8111-111111111111'
    styleGuideExtractMock.mockResolvedValue({
      novel: {
        id: novelId,
        userId: 'user-1',
        title: '胖橘重生之替渣龙治懿症',
        description: '后宫重生文',
        styleGuide: '二、文风规范\n1. 保持第三人称近距离叙事。',
        presetId: null,
        wordCountTarget: 5000,
        status: 'drafting',
        characterTemplate: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      styleGuide: '二、文风规范\n1. 保持第三人称近距离叙事。',
      chaptersUsed: 56,
      sourceWordCount: 523481,
    })

    const response = await app.inject({
      method: 'POST',
      url: `/api/novels/${novelId}/style-guide/extract`,
    })

    expect(response.statusCode).toBe(200)
    expect(styleGuideExtractMock).toHaveBeenCalledWith('user-1', novelId)
    expect(response.json()).toMatchObject({
      chaptersUsed: 56,
      sourceWordCount: 523481,
      styleGuide: '二、文风规范\n1. 保持第三人称近距离叙事。',
      novel: {
        title: '胖橘重生之替渣龙治懿症',
      },
    })
  })

  it('returns the current user active background AI jobs from the real route/controller stack', async () => {
    extractionActiveJobsMock.mockResolvedValue([
      {
        id: 'job-1',
        kind: 'extraction',
        novelId: '11111111-1111-4111-8111-111111111111',
        novelTitle: '胖橘重生之替渣龙治懿症',
        chapterId: '22222222-2222-4222-8222-222222222222',
        chapterTitle: '第一章',
        status: 'processing',
        triggerType: 'auto_save',
        errorMessage: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ])

    const response = await app.inject({
      method: 'GET',
      url: '/api/extraction/active',
    })

    expect(response.statusCode).toBe(200)
    expect(extractionActiveJobsMock).toHaveBeenCalledWith('user-1')
    expect(response.json()).toHaveLength(1)
    expect(response.json()[0]).toMatchObject({
      kind: 'extraction',
      novelTitle: '胖橘重生之替渣龙治懿症',
      chapterTitle: '第一章',
      status: 'processing',
    })
  })
})
