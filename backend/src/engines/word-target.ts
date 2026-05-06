import type { ParsedPreset } from '../types/domain.js'

const LENGTH_NUMBER_FRAGMENT = '[0-9０-９一二两三四五六七八九十百千万]+'
const LENGTH_RULE_PATTERNS = [
  new RegExp(`${LENGTH_NUMBER_FRAGMENT}\\s*(?:-|—|–|~|～|至|到)\\s*${LENGTH_NUMBER_FRAGMENT}\\s*字`, 'i'),
  new RegExp(
    `(?:至少|不少于|不低于|不得少于|不少|不超过|至多|最多|控制在|限定在|保持在|低于|高于)\\s*${LENGTH_NUMBER_FRAGMENT}\\s*字`,
    'i',
  ),
  new RegExp(`${LENGTH_NUMBER_FRAGMENT}\\s*字\\s*(?:以上|以下|以内|左右|上下|之间)`, 'i'),
  new RegExp(
    `(?:目标字数|字数(?:要求|限制|必须|需|应|控制|限定)?|篇幅(?:要求|限制|控制|限定)?)[^\\n。；]{0,24}${LENGTH_NUMBER_FRAGMENT}`,
    'i',
  ),
]

function isPromptEnabled(preset: ParsedPreset, promptId: string) {
  const prompt = preset.promptMap[promptId]
  if (!prompt?.enabled) {
    return false
  }

  const orderEntry = preset.promptOrderEntries.find((item) => item.identifier === promptId)
  return orderEntry ? orderEntry.enabled : true
}

function listEnabledPromptContents(preset: ParsedPreset) {
  const orderedPromptIds =
    preset.promptOrderEntries.length > 0 ? preset.promptOrderEntries.map((item) => item.identifier) : preset.promptOrder

  return orderedPromptIds
    .filter((promptId) => isPromptEnabled(preset, promptId))
    .map((promptId) => preset.promptMap[promptId]?.content ?? '')
    .filter(Boolean)
}

export function presetHasExplicitLengthRule(preset?: ParsedPreset | null) {
  if (!preset) {
    return false
  }

  return listEnabledPromptContents(preset).some((content) => {
    const normalized = content.replace(/\s+/g, ' ').trim()
    return LENGTH_RULE_PATTERNS.some((pattern) => pattern.test(normalized))
  })
}

export function resolveEffectiveWordTarget(input: {
  novelWordCountTarget: number
  explicitWordTarget?: number
  preset?: ParsedPreset | null
}) {
  if (typeof input.explicitWordTarget === 'number' && Number.isFinite(input.explicitWordTarget) && input.explicitWordTarget > 0) {
    return input.explicitWordTarget
  }

  if (presetHasExplicitLengthRule(input.preset)) {
    return undefined
  }

  return input.novelWordCountTarget
}
