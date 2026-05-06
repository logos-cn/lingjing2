import type { ApiKeyTestResult, AuditLog, PlatformApiKey, SafeUser, SystemConfig, UsageLog } from '../types/models'
import { http } from './http'

export async function getDashboard() {
  const { data } = await http.get<{ users: number; novels: number; chapters: number; totalTokens: number }>(
    '/api/admin/dashboard',
  )
  return data
}

export async function listUsers() {
  const { data } = await http.get<SafeUser[]>('/api/admin/users')
  return data
}

export async function createUser(payload: {
  username: string
  password: string
  role?: 'user' | 'admin'
  status?: 'active' | 'banned'
  dailyTokenLimit?: number
}) {
  const { data } = await http.post<SafeUser>('/api/admin/users', payload)
  return data
}

export async function updateUser(id: string, payload: Record<string, unknown>) {
  const { data } = await http.put<SafeUser>(`/api/admin/users/${id}`, payload)
  return data
}

export async function deleteUser(id: string) {
  await http.delete(`/api/admin/users/${id}`)
}

export async function listApiKeys() {
  const { data } = await http.get<PlatformApiKey[]>('/api/admin/apikeys')
  return data
}

export async function createApiKey(payload: Record<string, unknown>) {
  const { data } = await http.post<PlatformApiKey>('/api/admin/apikeys', payload)
  return data
}

export async function testApiKey(payload: Record<string, unknown>) {
  const { data } = await http.post<ApiKeyTestResult>('/api/admin/apikeys/test', payload)
  return data
}

export async function updateApiKey(id: string, payload: Record<string, unknown>) {
  const { data } = await http.put<PlatformApiKey>(`/api/admin/apikeys/${id}`, payload)
  return data
}

export async function deleteApiKey(id: string) {
  await http.delete(`/api/admin/apikeys/${id}`)
}

export async function listUsage() {
  const { data } = await http.get<UsageLog[]>('/api/admin/usage')
  return data
}

export interface UsageReportBucket {
  period: string
  tokenUsage: number
  apiCalls: number
  activeUsers: number
}

export interface UsageReportResult {
  granularity: 'hour' | 'day' | 'week' | 'month'
  buckets: UsageReportBucket[]
  totals: {
    tokenUsage: number
    apiCalls: number
    activeUsers: number
  }
}

export async function getUsageReport(params: {
  startDate?: string
  endDate?: string
  granularity?: 'hour' | 'day' | 'week' | 'month'
}) {
  const { data } = await http.get<UsageReportResult>('/api/admin/usage/report', { params })
  return data
}

export async function exportUsageReportCsv(params: {
  startDate?: string
  endDate?: string
}) {
  const response = await http.get('/api/admin/usage/report/export', {
    params,
    responseType: 'blob',
  })
  return response.data as Blob
}

export interface ReportSummary {
  novelCount: number
  chapterCount: number
  userCount: number
  avgWordCount: number
  totalWordCount: number
  avgChaptersPerNovel: number
  novelsByStatus: Record<string, number>
  topNovelsByChapters: Array<{ novelId: string; novelTitle: string; chapterCount: number; wordCount: number }>
  topActiveUsers: Array<{ userId: string; username: string; novelCount: number; chapterCount: number }>
  weeklyTrend: Array<{ date: string; tokens: number; calls: number }>
  growthRate: {
    novelsLastWeek: number
    chaptersLastWeek: number
    usersLastWeek: number
    novelsThisWeek: number
    chaptersThisWeek: number
    usersThisWeek: number
  }
}

export async function getReportSummary() {
  const { data } = await http.get<ReportSummary>('/api/admin/report/summary')
  return data
}

export async function listAudit() {
  const { data } = await http.get<AuditLog[]>('/api/admin/audit')
  return data
}

export async function listConfig() {
  const { data } = await http.get<SystemConfig[]>('/api/admin/config')
  return data
}

export async function updateConfig(payload: { key: string; value: unknown; description?: string }) {
  const { data } = await http.put<SystemConfig>('/api/admin/config', payload)
  return data
}
