import Fastify, { type FastifyError, type FastifyReply, type FastifyRequest } from 'fastify'
import { ZodError } from 'zod'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  getUsageReportMock,
  exportUsageReportCsvMock,
  getSummaryMock,
  dashboardMock,
} = vi.hoisted(() => ({
  getUsageReportMock: vi.fn(),
  exportUsageReportCsvMock: vi.fn(),
  getSummaryMock: vi.fn(),
  dashboardMock: vi.fn(),
}))

vi.mock('../middlewares/auth.js', () => ({
  requireAdmin: async (request: { authUser?: unknown }) => {
    request.authUser = {
      sub: 'admin-1',
      username: 'admin',
      role: 'admin',
    }
  },
  requireAuth: async (request: { authUser?: unknown }) => {
    request.authUser = {
      sub: 'user-1',
      username: 'tester',
      role: 'user',
    }
  },
}))

vi.mock('../services/admin-service.js', () => ({
  adminService: {
    dashboard: dashboardMock,
    getUsageReport: getUsageReportMock,
    exportUsageReportCsv: exportUsageReportCsvMock,
    getSummary: getSummaryMock,
    listUsers: vi.fn().mockResolvedValue([]),
    listApiKeys: vi.fn().mockResolvedValue([]),
    usage: vi.fn().mockResolvedValue([]),
    audit: vi.fn().mockResolvedValue([]),
    listConfig: vi.fn().mockResolvedValue([]),
  },
}))

import { registerAdminRoutes } from '../routes/admin.js'

describe('admin routes integration', () => {
  let app: ReturnType<typeof Fastify>

  beforeEach(async () => {
    dashboardMock.mockReset()
    getUsageReportMock.mockReset()
    exportUsageReportCsvMock.mockReset()
    getSummaryMock.mockReset()

    dashboardMock.mockResolvedValue({
      users: 5,
      novels: 12,
      chapters: 80,
      totalTokens: 500000,
    })

    app = Fastify()
    app.setErrorHandler((error: FastifyError | Error, _request: FastifyRequest, reply: FastifyReply) => {
      if (error instanceof ZodError) {
        reply.code(400).send({
          code: 'VALIDATION_ERROR',
          message: error.issues[0]?.message ?? '请求参数不合法',
          issues: error.issues,
        })
        return
      }
      reply.code(500).send({ code: 'INTERNAL_SERVER_ERROR', message: error.message })
    })
    await registerAdminRoutes(app)
    await app.ready()
  })

  afterEach(async () => {
    await app.close()
  })

  describe('GET /api/admin/dashboard', () => {
    it('returns dashboard counts', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/dashboard',
      })

      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual({
        users: 5,
        novels: 12,
        chapters: 80,
        totalTokens: 500000,
      })
    })
  })

  describe('GET /api/admin/usage/report', () => {
    it('returns usage report with default granularity', async () => {
      getUsageReportMock.mockResolvedValue({
        granularity: 'day',
        buckets: [
          { period: '2026-05-01T00:00:00.000Z', tokenUsage: 1000, apiCalls: 5, activeUsers: 2 },
          { period: '2026-05-02T00:00:00.000Z', tokenUsage: 2000, apiCalls: 8, activeUsers: 3 },
        ],
        totals: { tokenUsage: 3000, apiCalls: 13, activeUsers: 3 },
      })

      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/usage/report?startDate=2026-05-01&endDate=2026-05-03&granularity=day',
      })

      expect(response.statusCode).toBe(200)
      expect(getUsageReportMock).toHaveBeenCalledWith({
        startDate: '2026-05-01',
        endDate: '2026-05-03',
        granularity: 'day',
      })
      const body = response.json()
      expect(body.granularity).toBe('day')
      expect(body.buckets).toHaveLength(2)
      expect(body.totals.tokenUsage).toBe(3000)
    })

    it('defaults granularity to day when omitted', async () => {
      getUsageReportMock.mockResolvedValue({
        granularity: 'day',
        buckets: [],
        totals: { tokenUsage: 0, apiCalls: 0, activeUsers: 0 },
      })

      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/usage/report',
      })

      expect(response.statusCode).toBe(200)
      expect(getUsageReportMock).toHaveBeenCalledWith(
        expect.objectContaining({ granularity: 'day' }),
      )
    })

    it('accepts hour granularity', async () => {
      getUsageReportMock.mockResolvedValue({
        granularity: 'hour',
        buckets: [],
        totals: { tokenUsage: 0, apiCalls: 0, activeUsers: 0 },
      })

      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/usage/report?granularity=hour',
      })

      expect(response.statusCode).toBe(200)
      expect(getUsageReportMock).toHaveBeenCalledWith(
        expect.objectContaining({ granularity: 'hour' }),
      )
    })

    it('accepts week granularity', async () => {
      getUsageReportMock.mockResolvedValue({
        granularity: 'week',
        buckets: [],
        totals: { tokenUsage: 0, apiCalls: 0, activeUsers: 0 },
      })

      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/usage/report?granularity=week',
      })

      expect(response.statusCode).toBe(200)
      expect(getUsageReportMock).toHaveBeenCalledWith(
        expect.objectContaining({ granularity: 'week' }),
      )
    })

    it('accepts month granularity', async () => {
      getUsageReportMock.mockResolvedValue({
        granularity: 'month',
        buckets: [],
        totals: { tokenUsage: 0, apiCalls: 0, activeUsers: 0 },
      })

      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/usage/report?granularity=month',
      })

      expect(response.statusCode).toBe(200)
      expect(getUsageReportMock).toHaveBeenCalledWith(
        expect.objectContaining({ granularity: 'month' }),
      )
    })

    it('rejects invalid granularity', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/usage/report?granularity=year',
      })

      expect(response.statusCode).toBe(400)
    })
  })

  describe('GET /api/admin/usage/report/export', () => {
    it('returns CSV content type', async () => {
      exportUsageReportCsvMock.mockResolvedValue(
        'period,tokenUsage,apiCalls,activeUsers\n2026-05-01,1000,5,2',
      )

      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/usage/report/export?startDate=2026-05-01&endDate=2026-05-03',
      })

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('text/csv')
      expect(exportUsageReportCsvMock).toHaveBeenCalledWith({
        startDate: '2026-05-01',
        endDate: '2026-05-03',
        granularity: 'day',
      })
    })
  })

  describe('GET /api/admin/report/summary', () => {
    it('returns cross-novel summary', async () => {
      getSummaryMock.mockResolvedValue({
        novelCount: 12,
        chapterCount: 80,
        userCount: 5,
        avgWordCount: 2500,
        totalWordCount: 200000,
        avgChaptersPerNovel: 6.67,
        novelsByStatus: { drafting: 8, completed: 3, archived: 1 },
        topNovelsByChapters: [{ novelId: 'n1', novelTitle: 'Test Novel', chapterCount: 15, wordCount: 45000 }],
        topActiveUsers: [{ userId: 'u1', username: 'author1', novelCount: 3, chapterCount: 30 }],
        weeklyTrend: [{ date: '2026-05-01', tokens: 5000, calls: 20 }],
        growthRate: {
          novelsLastWeek: 2,
          chaptersLastWeek: 10,
          usersLastWeek: 1,
          novelsThisWeek: 3,
          chaptersThisWeek: 15,
          usersThisWeek: 2,
        },
      })

      const response = await app.inject({
        method: 'GET',
        url: '/api/admin/report/summary',
      })

      expect(response.statusCode).toBe(200)
      const body = response.json()
      expect(body.novelCount).toBe(12)
      expect(body.chapterCount).toBe(80)
      expect(body.userCount).toBe(5)
      expect(body.topNovelsByChapters).toHaveLength(1)
      expect(body.topActiveUsers).toHaveLength(1)
      expect(body.weeklyTrend).toHaveLength(1)
      expect(body.growthRate.novelsThisWeek).toBe(3)
    })
  })
})
