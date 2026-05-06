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
  app.post('/api/auth/avatar', { preHandler: requireAuth }, authController.uploadAvatar)

  // Serve uploaded avatar files
  app.get('/avatars/:filename', async (request, reply) => {
    const { join, extname } = await import('node:path')
    const { readFileSync, existsSync } = await import('node:fs')
    const filename = (request.params as { filename: string }).filename
    const path = join(process.cwd(), 'uploads', 'avatars', filename)
    if (!existsSync(path)) {
      reply.status(404).send()
      return
    }
    const ext = extname(filename).toLowerCase()
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
    }
    reply.header('Content-Type', mimeMap[ext] || 'image/png')
    reply.header('Cache-Control', 'public, max-age=86400')
    return readFileSync(path)
  })
}
