import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'

import { aiProviderService } from '../services/ai-provider-service.js'
import { closeSse, initSse, writeSseEvent } from '../utils/sse.js'

const aiBodySchema = z.object({
  selection: z.string().optional(),
  userMessage: z.string().optional(),
  wordTarget: z.number().int().positive().optional(),
  currentContent: z.string().optional(),
  currentContentHtml: z.string().optional(),
  previewOnly: z.boolean().optional(),
})

async function streamAction(
  request: FastifyRequest,
  reply: FastifyReply,
  action:
    | 'generate_chapter'
    | 'continue_writing'
    | 'rewrite_selection'
    | 'expand_selection'
    | 'polish_selection'
    | 'chat_assist',
) {
  const params = z.object({ novelId: z.string().uuid(), chapterId: z.string().uuid() }).parse(request.params)
  const body = aiBodySchema.parse(request.body)
  const abortController = new AbortController()
  request.raw.on('close', () => abortController.abort())

  initSse(reply)

  try {
    await aiProviderService.streamAction(
      request.authUser.sub,
      request.authUser.username,
      {
        action,
        novelId: params.novelId,
        chapterId: params.chapterId,
        selection: body.selection,
        userMessage: body.userMessage,
        wordTarget: body.wordTarget,
        currentContent: body.currentContent,
        currentContentHtml: body.currentContentHtml,
        previewOnly: body.previewOnly,
      },
      abortController.signal,
      {
        onToken(payload) {
          writeSseEvent(reply, 'token', payload)
        },
        onDone(payload) {
          writeSseEvent(reply, 'done', payload)
        },
      },
    )
  } catch (error) {
    writeSseEvent(reply, 'error', {
      code: error instanceof Error ? error.name : 'AI_ERROR',
      message: error instanceof Error ? error.message : 'AI 处理失败',
    })
  } finally {
    closeSse(reply)
  }
}

export const aiController = {
  generateChapter(request: FastifyRequest, reply: FastifyReply) {
    return streamAction(request, reply, 'generate_chapter')
  },
  continueWriting(request: FastifyRequest, reply: FastifyReply) {
    return streamAction(request, reply, 'continue_writing')
  },
  rewriteSelection(request: FastifyRequest, reply: FastifyReply) {
    return streamAction(request, reply, 'rewrite_selection')
  },
  expandSelection(request: FastifyRequest, reply: FastifyReply) {
    return streamAction(request, reply, 'expand_selection')
  },
  polishSelection(request: FastifyRequest, reply: FastifyReply) {
    return streamAction(request, reply, 'polish_selection')
  },
  chatAssist(request: FastifyRequest, reply: FastifyReply) {
    return streamAction(request, reply, 'chat_assist')
  },
}
