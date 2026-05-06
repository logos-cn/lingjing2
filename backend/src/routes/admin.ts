import type { FastifyInstance } from 'fastify'

import { adminController } from '../controllers/admin-controller.js'
import { requireAdmin } from '../middlewares/auth.js'

export async function registerAdminRoutes(app: FastifyInstance) {
  app.register(async (adminApp) => {
    adminApp.addHook('preHandler', requireAdmin)
    adminApp.get('/api/admin/dashboard', adminController.dashboard)
    adminApp.get('/api/admin/users', adminController.users)
    adminApp.post('/api/admin/users', adminController.createUser)
    adminApp.put('/api/admin/users/:userId', adminController.updateUser)
    adminApp.delete('/api/admin/users/:userId', adminController.deleteUser)
    adminApp.get('/api/admin/apikeys', adminController.apiKeys)
    adminApp.post('/api/admin/apikeys', adminController.createApiKey)
    adminApp.post('/api/admin/apikeys/test', adminController.testApiKey)
    adminApp.put('/api/admin/apikeys/:id', adminController.updateApiKey)
    adminApp.delete('/api/admin/apikeys/:id', adminController.deleteApiKey)
    adminApp.get('/api/admin/usage', adminController.usage)
    adminApp.get('/api/admin/usage/report', adminController.usageReport)
    adminApp.get('/api/admin/usage/report/export', adminController.usageReportExport)
    adminApp.get('/api/admin/report/summary', adminController.reportSummary)
    adminApp.get('/api/admin/audit', adminController.audit)
    adminApp.get('/api/admin/config', adminController.config)
    adminApp.put('/api/admin/config', adminController.updateConfig)
  })
}
