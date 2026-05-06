import { getDb } from '../database/knex.js'

export async function sumUsageTokensForUserBetween(userId: string, startAt: Date, endAt: Date) {
  const result = await getDb()('usage_logs')
    .where({ user_id: userId })
    .where('created_at', '>=', startAt)
    .where('created_at', '<', endAt)
    .sum<{ total_tokens?: string | number | null }>('total_tokens as total_tokens')
    .first()

  return Number(result?.total_tokens ?? 0)
}

export async function sumUsageTokensForUsersBetween(userIds: string[], startAt: Date, endAt: Date) {
  if (userIds.length === 0) {
    return new Map<string, number>()
  }

  const rows = await getDb()('usage_logs')
    .select('user_id')
    .whereIn('user_id', userIds)
    .where('created_at', '>=', startAt)
    .where('created_at', '<', endAt)
    .groupBy('user_id')
    .sum<Array<{ user_id: string; total_tokens?: string | number | null }>>('total_tokens as total_tokens')

  return new Map(rows.map((row) => [row.user_id, Number(row.total_tokens ?? 0)]))
}
