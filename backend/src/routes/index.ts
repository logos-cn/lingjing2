import type { FastifyInstance } from 'fastify'

import { registerAdminRoutes } from './admin.js'
import { registerAuthRoutes } from './auth.js'
import { registerHealthRoutes } from './health.js'
import { registerNovelRoutes } from './novels.js'
import { registerPresetRoutes } from './presets.js'

export async function registerRoutes(app: FastifyInstance) {
  await registerHealthRoutes(app)
  await registerAuthRoutes(app)
  await registerPresetRoutes(app)
  await registerNovelRoutes(app)
  await registerAdminRoutes(app)
}
