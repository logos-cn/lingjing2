import { authService } from './auth-service.js'

const REFRESH_CLEANUP_INTERVAL_MS = 15 * 60 * 1000

export function startHousekeepingTasks(log: { info: (message: string, meta?: Record<string, unknown>) => void }) {
  const timer = setInterval(async () => {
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
  }, REFRESH_CLEANUP_INTERVAL_MS)

  return () => clearInterval(timer)
}
