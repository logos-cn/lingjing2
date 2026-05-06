import { apiBaseUrl } from '../api/http'

export interface SseHandlers<TToken = unknown, TDone = unknown, TError = unknown> {
  onToken?: (payload: TToken) => void
  onDone?: (payload: TDone) => void
  onError?: (payload: TError) => void
}

export async function postSse<TToken = unknown, TDone = unknown, TError = unknown>(
  path: string,
  body: Record<string, unknown>,
  handlers: SseHandlers<TToken, TDone, TError>,
) {
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    throw new Error(`流式请求失败: ${response.status}`)
  }

  if (!response.body) {
    throw new Error('未收到流式响应')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done })

    let boundary = buffer.indexOf('\n\n')
    while (boundary >= 0) {
      const rawEvent = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      const lines = rawEvent.split('\n').map((line) => line.trim())
      const event = lines.find((line) => line.startsWith('event:'))?.slice(6).trim()
      const dataLine = lines.find((line) => line.startsWith('data:'))?.slice(5).trim()
      if (event && dataLine) {
        const payload = JSON.parse(dataLine)
        if (event === 'token') {
          await Promise.resolve(handlers.onToken?.(payload))
        } else if (event === 'done') {
          await Promise.resolve(handlers.onDone?.(payload))
        } else if (event === 'error') {
          await Promise.resolve(handlers.onError?.(payload))
        }
      }

      boundary = buffer.indexOf('\n\n')
    }

    if (done) {
      break
    }
  }
}
