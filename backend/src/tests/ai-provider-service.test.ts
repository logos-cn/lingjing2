import { describe, expect, it } from 'vitest'

import { buildStreamingRequestBody, finalizeVisibleOutputText, resolveAiUsage } from '../services/ai-provider-service.js'

describe('buildStreamingRequestBody', () => {
  it('disables thinking on the compatibility-first attempt', () => {
    const body = buildStreamingRequestBody({
      model: 'deepseek-chat',
      messages: [{ role: 'user', content: '写一段正文' }],
      boundedModelParams: {
        temperature: 0.7,
        topP: 0.9,
        frequencyPenalty: 0.1,
        presencePenalty: 0.2,
        maxTokens: 1024,
        stopStrings: ['</content>'],
        seed: 7,
      },
      disableThinking: true,
    })

    expect(body).toMatchObject({
      model: 'deepseek-chat',
      stream: true,
      temperature: 0.7,
      top_p: 0.9,
      frequency_penalty: 0.1,
      presence_penalty: 0.2,
      max_tokens: 1024,
      stop: ['</content>'],
      seed: 7,
      thinking: {
        type: 'disabled',
      },
      stream_options: {
        include_usage: true,
      },
    })
  })

  it('omits thinking when falling back to a plain compatible request', () => {
    const body = buildStreamingRequestBody({
      model: 'deepseek-chat',
      messages: [{ role: 'user', content: '继续写下去' }],
      boundedModelParams: {
        maxTokens: 512,
      },
      disableThinking: false,
    })

    expect(body.max_tokens).toBe(512)
    expect(body).not.toHaveProperty('thinking')
  })

  it('re-sanitizes final visible output after helper-stage mutations', () => {
    const visible = finalizeVisibleOutputText('<think>先分析</think><content>真正正文</content>', [], [])

    expect(visible).toBe('真正正文')
  })

  it('preserves provider usage and cache hit statistics when available', () => {
    const usage = resolveAiUsage({
      rawUsage: {
        prompt_tokens: 1200,
        completion_tokens: 320,
        total_tokens: 1520,
        prompt_cache_hit_tokens: 900,
        prompt_cache_miss_tokens: 300,
      },
      estimatedInputTokens: 1100,
      estimatedOutputTokens: 280,
      durationMs: 3210,
      model: 'deepseek-chat',
      apiKeySource: 'platform',
      platformKeyId: 'key-1',
    })

    expect(usage).toEqual({
      inputTokens: 1200,
      outputTokens: 320,
      totalTokens: 1520,
      durationMs: 3210,
      model: 'deepseek-chat',
      apiKeySource: 'platform',
      platformKeyId: 'key-1',
      cacheHitTokens: 900,
      cacheMissTokens: 300,
    })
  })

  it('falls back to estimated usage when provider usage is missing', () => {
    const usage = resolveAiUsage({
      rawUsage: null,
      estimatedInputTokens: 800,
      estimatedOutputTokens: 260,
      durationMs: 980,
      model: 'deepseek-chat',
      apiKeySource: 'platform',
      platformKeyId: null,
    })

    expect(usage).toEqual({
      inputTokens: 800,
      outputTokens: 260,
      totalTokens: 1060,
      durationMs: 980,
      model: 'deepseek-chat',
      apiKeySource: 'platform',
      platformKeyId: null,
    })
  })
})
