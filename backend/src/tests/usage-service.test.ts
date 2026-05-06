import { describe, expect, it } from 'vitest'

import { evaluateDailyQuota, getCurrentDayWindow } from '../services/usage-service.js'

describe('usage service quota helpers', () => {
  it('builds a local day window aligned to midnight', () => {
    const { start, end } = getCurrentDayWindow(new Date(2026, 3, 26, 14, 23, 45))

    expect(start.getFullYear()).toBe(2026)
    expect(start.getMonth()).toBe(3)
    expect(start.getDate()).toBe(26)
    expect(start.getHours()).toBe(0)
    expect(start.getMinutes()).toBe(0)
    expect(start.getSeconds()).toBe(0)

    expect(end.getFullYear()).toBe(2026)
    expect(end.getMonth()).toBe(3)
    expect(end.getDate()).toBe(27)
    expect(end.getHours()).toBe(0)
    expect(end.getMinutes()).toBe(0)
    expect(end.getSeconds()).toBe(0)
  })

  it('rejects requests after the daily quota is exhausted', () => {
    const decision = evaluateDailyQuota({
      dailyTokenLimit: 1000,
      usedTokens: 1000,
      estimatedInputTokens: 120,
      requestedMaxTokens: 500,
      actionType: 'generate_chapter',
    })

    expect(decision.allowed).toBe(false)
    if (decision.allowed) {
      throw new Error('Expected quota evaluation to reject exhausted quota')
    }
    expect(decision.reason).toBe('limit_reached')
  })

  it('rejects requests when remaining quota cannot cover input plus output reserve', () => {
    const decision = evaluateDailyQuota({
      dailyTokenLimit: 1000,
      usedTokens: 760,
      estimatedInputTokens: 80,
      requestedMaxTokens: 500,
      actionType: 'generate_chapter',
    })

    expect(decision.allowed).toBe(false)
    if (decision.allowed) {
      throw new Error('Expected quota evaluation to reject insufficient remaining quota')
    }
    expect(decision.reason).toBe('insufficient_remaining')
    expect(decision.remainingTokens).toBe(240)
  })

  it('caps output tokens by the actual remaining budget', () => {
    const decision = evaluateDailyQuota({
      dailyTokenLimit: 2000,
      usedTokens: 1200,
      estimatedInputTokens: 200,
      requestedMaxTokens: 900,
      actionType: 'chat_assist',
    })

    expect(decision.allowed).toBe(true)
    if (!decision.allowed) {
      throw new Error('Expected quota evaluation to allow this request')
    }
    expect(decision.remainingTokens).toBe(800)
    expect(decision.allowedOutputTokens).toBe(600)
  })

  it('treats a zero daily quota as unlimited', () => {
    const decision = evaluateDailyQuota({
      dailyTokenLimit: 0,
      usedTokens: 999999,
      estimatedInputTokens: 5000,
      requestedMaxTokens: 4096,
      actionType: 'generate_chapter',
    })

    expect(decision.allowed).toBe(true)
    if (!decision.allowed) {
      throw new Error('Expected zero quota to be treated as unlimited')
    }
    expect(decision.remainingTokens).toBe(Number.POSITIVE_INFINITY)
    expect(decision.allowedOutputTokens).toBe(4096)
  })
})
