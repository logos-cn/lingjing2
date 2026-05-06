import type { AuthResult, ModelOption, SessionPayload, SafeUser } from '../types/models'
import { http } from './http'

export async function register(payload: { username: string; password: string; inviteCode?: string }) {
  const { data } = await http.post<AuthResult>('/api/auth/register', payload)
  return data
}

export async function login(payload: { username: string; password: string }) {
  const { data } = await http.post<AuthResult>('/api/auth/login', payload)
  return data
}

export async function refresh(refreshToken?: string) {
  const { data } = await http.post<AuthResult>('/api/auth/refresh', refreshToken ? { refreshToken } : {})
  return data
}

export async function logout() {
  await http.post('/api/auth/logout')
}

export async function getSession() {
  const { data } = await http.get<SessionPayload>('/api/auth/session')
  return data
}

export async function updateSettings(payload: {
  ownApiKey?: string | null
  ownApiBase?: string | null
  ownApiModel?: string | null
  dailyTokenLimit?: number
}) {
  const { data } = await http.put<{ user: SafeUser }>('/api/auth/settings', payload)
  return data.user
}

export async function listOwnModels(payload: {
  ownApiBase?: string | null
  ownApiKey?: string
}) {
  const { data } = await http.post<{ models: ModelOption[] }>('/api/auth/models', payload)
  return data.models
}

export async function updateProfile(payload: {
  nickname?: string | null
  avatarUrl?: string | null
}) {
  const { data } = await http.put<{ user: SafeUser }>('/api/auth/profile', payload)
  return data.user
}

export async function getStats() {
  const { data } = await http.get<{
    cumulativeTokens: number
    cumulativeOutputTokens: number
    estimatedAiChars: number
    totalRequests: number
  }>('/api/auth/stats')
  return data
}

export async function uploadAvatar(imageDataUrl: string) {
  const { data } = await http.post<{ url: string }>('/api/auth/avatar', { image: imageDataUrl })
  return data
}
