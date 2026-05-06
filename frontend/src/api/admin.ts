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
