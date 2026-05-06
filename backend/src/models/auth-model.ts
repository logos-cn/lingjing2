import { getDb } from '../database/knex.js'
import type { RefreshSessionRow, UserRow } from '../types/domain.js'

export async function findUserByUsername(username: string) {
  return (await getDb()<UserRow>('users').where({ username }).first()) ?? null
}

export async function findUserById(id: string) {
  return (await getDb()<UserRow>('users').where({ id }).first()) ?? null
}

export async function createUser(input: {
  username: string
  password_hash: string
  role?: 'user' | 'admin'
  status?: 'active' | 'banned'
  daily_token_limit: number
}) {
  const [row] = await getDb()<UserRow>('users')
    .insert({
      ...input,
      role: input.role ?? 'user',
      status: input.status ?? 'active',
    })
    .returning('*')

  return row
}

export async function updateUser(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<UserRow>('users')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function createRefreshSession(input: {
  id: string
  user_id: string
  refresh_token_hash: string
  expires_at: Date
}) {
  const [row] = await getDb()<RefreshSessionRow>('refresh_sessions').insert(input).returning('*')
  return row
}

export async function findRefreshSessionById(id: string) {
  return (await getDb()<RefreshSessionRow>('refresh_sessions').where({ id }).first()) ?? null
}

export async function deleteRefreshSession(id: string) {
  await getDb()('refresh_sessions').where({ id }).delete()
}

export async function deleteRefreshSessionsForUser(userId: string) {
  await getDb()('refresh_sessions').where({ user_id: userId }).delete()
}

export async function deleteExpiredRefreshSessions(before: Date) {
  return getDb()('refresh_sessions')
    .where('expires_at', '<', before)
    .delete()
}
