import type { FastifyInstance } from 'fastify'

import { presetController } from '../controllers/preset-controller.js'
import { requireAuth } from '../middlewares/auth.js'

export async function registerPresetRoutes(app: FastifyInstance) {
  app.register(async (authedApp) => {
    authedApp.addHook('preHandler', requireAuth)
    authedApp.post('/api/presets/import', presetController.import)
    authedApp.get('/api/presets', presetController.list)
    authedApp.get('/api/presets/:id', presetController.get)
    authedApp.put('/api/presets/:id', presetController.update)
    authedApp.delete('/api/presets/:id', presetController.remove)
    authedApp.post('/api/presets/:id/duplicate', presetController.duplicate)
    authedApp.get('/api/presets/:id/export', presetController.export)
    authedApp.get('/api/presets/:id/settings', presetController.getSettings)
    authedApp.put('/api/presets/:id/settings', presetController.saveSettings)
  })
}
