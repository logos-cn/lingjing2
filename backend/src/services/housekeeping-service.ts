import { getDb } from '../database/knex.js'
import { authService } from './auth-service.js'

const REFRESH_CLEANUP_INTERVAL_MS = 15 * 60 * 1000

async function cleanupExcessSnapshots() {
  // Keep only the 20 most recent snapshots per chapter
  const deleted = await getDb().raw(`
    DELETE FROM snapshots
    WHERE id IN (
      SELECT id FROM (
        SELECT id,
          ROW_NUMBER() OVER (PARTITION BY chapter_id ORDER BY created_at DESC) AS rn
        FROM snapshots
      ) ranked
      WHERE ranked.rn > 20
    )
  `)
  return deleted.rowCount ?? 0
}

async function cleanupOldChapterMessages() {
  // Delete chapter messages older than 90 days
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
  const deleted = await getDb()('chapter_messages')
    .where('created_at', '<', cutoff)
    .delete()
  return deleted
}

export function startHousekeepingTasks(log: { info: (message: string, meta?: Record<string, unknown>) => void }) {
  const timer = setInterval(async () => {
    // Cleanup expired sessions
    try {
      const deleted = await authService.cleanupExpiredSessions()
      if (deleted > 0) {
        log.info('Expired refresh sessions cleaned.', { deleted })
      }
    } catch (error) {
      log.info('Expired refresh session cleanup failed.', {
        message: error instanceof Error ? error.message : 'unknown-error',
      })
    }

    // Cleanup excess snapshots (keep 20 per chapter)
    try {
      const deleted = await cleanupExcessSnapshots()
      if (deleted > 0) {
        log.info('Excess snapshots cleaned.', { deleted })
      }
    } catch (error) {
      log.info('Snapshot cleanup failed.', {
        message: error instanceof Error ? error.message : 'unknown-error',
      })
    }

    // Cleanup old chapter messages (>90 days)
    try {
      const deleted = await cleanupOldChapterMessages()
      if (deleted > 0) {
        log.info('Old chapter messages cleaned.', { deleted })
      }
    } catch (error) {
      log.info('Chapter message cleanup failed.', {
        message: error instanceof Error ? error.message : 'unknown-error',
      })
    }
  }, REFRESH_CLEANUP_INTERVAL_MS)

  return () => clearInterval(timer)
}
