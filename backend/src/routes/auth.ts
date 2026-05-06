import type { FastifyInstance } from 'fastify'

import { authController } from '../controllers/auth-controller.js'
import { requireAuth } from '../middlewares/auth.js'

export async function registerAuthRoutes(app: FastifyInstance) {
  app.post('/api/auth/register', authController.register)
  app.post('/api/auth/login', authController.login)
  app.post('/api/auth/refresh', authController.refresh)
  app.post('/api/auth/logout', authController.logout)
  app.get('/api/auth/session', { preHandler: requireAuth }, authController.session)
  app.post('/api/auth/models', { preHandler: requireAuth }, authController.listOwnModels)
  app.put('/api/auth/settings', { preHandler: requireAuth }, authController.updateSettings)
  app.put('/api/auth/profile', { preHandler: requireAuth }, authController.updateProfile)
  app.get('/api/auth/stats', { preHandler: requireAuth }, authController.getStats)
}
