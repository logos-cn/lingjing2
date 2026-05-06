import type { FastifyReply } from 'fastify'

export function initSse(reply: FastifyReply) {
  reply.hijack()
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })
}

export function writeSseEvent(reply: FastifyReply, event: 'token' | 'done' | 'error', payload: unknown) {
  reply.raw.write(`event: ${event}\n`)
  reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`)
}

export function closeSse(reply: FastifyReply) {
  reply.raw.end()
}
