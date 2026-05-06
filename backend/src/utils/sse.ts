import type { FastifyReply } from 'fastify'

export function initSse(reply: FastifyReply) {
  reply.hijack()
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  reply.raw.flushHeaders()
}

/**
 * Send SSE heartbeat (comment line) to keep the connection alive
 * through proxies and load balancers that may close idle connections.
 * Call this on a setInterval (e.g. every 15s).
 */
export function writeSseHeartbeat(reply: FastifyReply) {
  try {
    reply.raw.write(': heartbeat\n\n')
  } catch {
    // Connection already closed
  }
}

export function writeSseEvent(reply: FastifyReply, event: 'token' | 'done' | 'error', payload: unknown) {
  try {
    reply.raw.write(`event: ${event}\n`)
    reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`)
  } catch {
    // Connection already closed by client
  }
}

export function closeSse(reply: FastifyReply) {
  try {
    reply.raw.end()
  } catch {
    // Connection already closed
  }
}
