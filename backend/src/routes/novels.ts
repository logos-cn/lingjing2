import type { FastifyInstance } from 'fastify'

import { aiController } from '../controllers/ai-controller.js'
import { chapterController } from '../controllers/chapter-controller.js'
import { characterController } from '../controllers/character-controller.js'
import { eventController } from '../controllers/event-controller.js'
import { extractionController } from '../controllers/extraction-controller.js'
import { novelController } from '../controllers/novel-controller.js'
import { worldbookController } from '../controllers/worldbook-controller.js'
import { requireAuth } from '../middlewares/auth.js'

export async function registerNovelRoutes(app: FastifyInstance) {
  app.register(async (authedApp) => {
    authedApp.addHook('preHandler', requireAuth)

    authedApp.post('/api/novels', novelController.create)
    authedApp.get('/api/novels', novelController.list)
    authedApp.get('/api/novels/:id', novelController.get)
    authedApp.put('/api/novels/:id', novelController.update)
    authedApp.post('/api/novels/:id/style-guide/extract', novelController.extractStyleGuide)
    authedApp.post('/api/novels/:id/import', novelController.importProjectData)
    authedApp.delete('/api/novels/:id', novelController.remove)
    authedApp.put('/api/novels/:id/archive', novelController.archive)
    authedApp.get('/api/novels/:id/export/docx', novelController.exportDocx)

    authedApp.post('/api/novels/:novelId/chapters', chapterController.create)
    authedApp.get('/api/novels/:novelId/chapters', chapterController.list)
    authedApp.get('/api/novels/:novelId/chapters/:chapterId', chapterController.get)
    authedApp.put('/api/novels/:novelId/chapters/:chapterId', chapterController.update)
    authedApp.delete('/api/novels/:novelId/chapters/:chapterId', chapterController.remove)
    authedApp.put('/api/novels/:novelId/chapters/reorder', chapterController.reorder)
    authedApp.get('/api/novels/:novelId/chapters/:chapterId/history', chapterController.history)
    authedApp.post('/api/novels/:novelId/chapters/:chapterId/restore', chapterController.restore)

    authedApp.post('/api/novels/:novelId/chapters/:chapterId/generate-chapter', aiController.generateChapter)
    authedApp.post('/api/novels/:novelId/chapters/:chapterId/continue-writing', aiController.continueWriting)
    authedApp.post('/api/novels/:novelId/chapters/:chapterId/rewrite-selection', aiController.rewriteSelection)
    authedApp.post('/api/novels/:novelId/chapters/:chapterId/expand-selection', aiController.expandSelection)
    authedApp.post('/api/novels/:novelId/chapters/:chapterId/polish-selection', aiController.polishSelection)
    authedApp.post('/api/novels/:novelId/chapters/:chapterId/chat-assist', aiController.chatAssist)
    authedApp.post('/api/novels/:novelId/chat-assist', aiController.chatAssistNovel)

    authedApp.post('/api/novels/:novelId/worldbook', worldbookController.create)
    authedApp.get('/api/novels/:novelId/worldbook', worldbookController.list)
    authedApp.post('/api/novels/:novelId/worldbook/assist', worldbookController.assist)
    authedApp.put('/api/novels/:novelId/worldbook/:entryId', worldbookController.update)
    authedApp.delete('/api/novels/:novelId/worldbook/:entryId', worldbookController.remove)
    authedApp.put('/api/novels/:novelId/worldbook/:entryId/confirm', worldbookController.confirm)

    authedApp.post('/api/novels/:novelId/characters', characterController.create)
    authedApp.get('/api/novels/:novelId/characters', characterController.list)
    authedApp.put('/api/novels/:novelId/characters/:characterId', characterController.update)
    authedApp.delete('/api/novels/:novelId/characters/:characterId', characterController.remove)
    authedApp.put('/api/novels/:novelId/characters/:characterId/confirm', characterController.confirm)
    authedApp.get('/api/novels/:novelId/characters/relationships', characterController.relationships)

    authedApp.post('/api/novels/:novelId/events', eventController.create)
    authedApp.get('/api/novels/:novelId/events', eventController.list)
    authedApp.put('/api/novels/:novelId/events/:eventId', eventController.update)
    authedApp.delete('/api/novels/:novelId/events/:eventId', eventController.remove)
    authedApp.put('/api/novels/:novelId/events/:eventId/confirm', eventController.confirm)

    authedApp.get('/api/extraction/active', extractionController.activeJobs)
    authedApp.post('/api/novels/:novelId/extraction/trigger', extractionController.trigger)
    authedApp.post('/api/novels/:novelId/extraction/manual-run', extractionController.manualRun)
    authedApp.get('/api/novels/:novelId/extraction/jobs', extractionController.jobs)
    authedApp.get('/api/novels/:novelId/extraction/changes', extractionController.changes)
    authedApp.put('/api/novels/:novelId/extraction/changes/:changeId/accept', extractionController.accept)
    authedApp.put('/api/novels/:novelId/extraction/changes/:changeId/reject', extractionController.reject)
    authedApp.put('/api/novels/:novelId/extraction/batch-accept', (request, reply) =>
      extractionController.batch(request, reply, 'accept'),
    )
    authedApp.put('/api/novels/:novelId/extraction/batch-reject', (request, reply) =>
      extractionController.batch(request, reply, 'reject'),
    )
  })
}
