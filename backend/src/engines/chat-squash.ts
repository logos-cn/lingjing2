import type { PromptMessage } from '../types/domain.js'
import { clipText, estimateTokens } from '../utils/text.js'

export function squashMessages(messages: PromptMessage[], maxContext: number) {
  const tokenBudget = Math.floor(maxContext * 0.8)
  let total = messages.reduce((sum, message) => sum + estimateTokens(message.content), 0)

  if (total <= tokenBudget) {
    return messages
  }

  const next = [...messages]
  for (let index = 0; index < next.length && total > tokenBudget; index += 1) {
    if (next[index]?.role !== 'assistant') {
      continue
    }

    const squashedContent = `[前文摘要]\n${clipText(next[index].content, 280)}`
    total -= estimateTokens(next[index].content)
    next[index] = {
      ...next[index],
      content: squashedContent,
    }
    total += estimateTokens(squashedContent)
  }

  return next
}
