import type { PromptMessage, RegexScript } from '../types/domain.js'

const STRUCTURED_VISIBLE_KEYS = [
  'end_output',
  'output',
  'final_output',
  'answer',
  'message',
  'body',
  'content',
  'maintext',
  'text',
  '正文',
  '文本',
]
const IGNORED_STRUCTURED_KEYS = new Set(['thinking', 'reasoning', 'reasoning_content', 'analysis', 'thought', 'thoughts'])

function normalizeRegex(input: string) {
  const directPattern = input.trim()
  const match = directPattern.match(/^\/([\s\S]*)\/([dgimsuvy]*)$/)
  if (!match) {
    return {
      pattern: directPattern,
      flags: 'g',
    }
  }

  const [, pattern, rawFlags = ''] = match
  const flags = rawFlags.includes('g') ? rawFlags : `${rawFlags}g`
  return {
    pattern,
    flags,
  }
}

function compileRegex(script: RegexScript) {
  const { pattern, flags } = normalizeRegex(script.findRegex)
  return new RegExp(pattern, flags)
}

function matchesDepth(script: RegexScript, depth: number) {
  if (script.minDepth != null && depth < script.minDepth) {
    return false
  }

  if (script.maxDepth != null && depth > script.maxDepth) {
    return false
  }

  return true
}

function matchesPhase(script: RegexScript, phase: 'prompt' | 'output') {
  if (script.disabled || !script.findRegex) {
    return false
  }

  if (phase === 'prompt') {
    return script.placement.includes(1)
  }

  if (script.promptOnly) {
    return false
  }

  return script.placement.includes(2)
}

export function applyRegexScripts(
  text: string,
  scripts: RegexScript[],
  options: {
    phase: 'prompt' | 'output'
    depth?: number
    includeMarkdownOnly?: boolean
  },
) {
  let output = text
  const depth = options.depth ?? 0
  const includeMarkdownOnly = options.includeMarkdownOnly ?? true

  for (const script of scripts) {
    if (!matchesPhase(script, options.phase) || !matchesDepth(script, depth)) {
      continue
    }

    if (options.phase === 'output' && !includeMarkdownOnly && script.markdownOnly) {
      continue
    }

    try {
      output = output.replace(compileRegex(script), script.replaceString)
    } catch {
      continue
    }
  }

  return output
}

export function applyRegexScriptsToMessages(messages: PromptMessage[], scripts: RegexScript[]) {
  return messages.map((message, index, source) => ({
    ...message,
    content: applyRegexScripts(message.content, scripts, {
      phase: 'prompt',
      depth: source.length - index - 1,
    }),
  }))
}

function stripHtmlComments(text: string) {
  return text.replace(/<!--[\s\S]*?(?:-->|$)/g, '')
}

function stripHiddenBlocks(text: string, tagName: string) {
  const openClosePattern = new RegExp(`<${tagName}[^>]*>[\\s\\S]*?(?:<\\/${tagName}>|$)`, 'gi')
  return text.replace(openClosePattern, '')
}

function stripWrapperTags(text: string, tagName: string) {
  const pattern = new RegExp(`</?${tagName}[^>]*>`, 'gi')
  return text.replace(pattern, '')
}

function stripThinkingMarkers(text: string) {
  const pairedMarkerPattern = /<[|｜]begin_of_(?:thinking|reasoning)[|｜]>[\s\S]*?(?:<[|｜]end_of_(?:thinking|reasoning)[|｜]>)/gi
  const unclosedMarkerBeforeContentPattern = /<[|｜]begin_of_(?:thinking|reasoning)[|｜]>[\s\S]*?(?=<content\b)/gi
  return text
    .replace(pairedMarkerPattern, '')
    .replace(unclosedMarkerBeforeContentPattern, '')
    .replace(/<[|｜](?:begin|end)_of_(?:thinking|reasoning)[|｜]>/gi, '')
}

function unwrapJsonFence(text: string) {
  const match = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  return match?.[1]?.trim() ?? text
}

function findStructuredVisibleContent(value: unknown): string | null {
  if (!value || typeof value !== 'object') {
    return null
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const nested = findStructuredVisibleContent(item)
      if (nested) {
        return nested
      }
    }
    return null
  }

  const record = value as Record<string, unknown>
  for (const key of STRUCTURED_VISIBLE_KEYS) {
    const candidate = record[key]
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate
    }

    const nestedCandidate = findStructuredVisibleContent(candidate)
    if (nestedCandidate) {
      return nestedCandidate
    }
  }

  for (const [key, nested] of Object.entries(record)) {
    if (IGNORED_STRUCTURED_KEYS.has(key)) {
      continue
    }

    const candidate = findStructuredVisibleContent(nested)
    if (candidate) {
      return candidate
    }
  }

  return null
}

export function extractStructuredVisibleContent(text: string) {
  const candidate = unwrapJsonFence(text).trim()
  if (!candidate.startsWith('{') && !candidate.startsWith('[')) {
    return null
  }

  try {
    return findStructuredVisibleContent(JSON.parse(candidate))
  } catch {
    return null
  }
}

export function sanitizeGeneratedOutput(text: string, scripts: RegexScript[]) {
  let output = stripThinkingMarkers(stripHtmlComments(text))
  const hiddenBlockTags = ['think', '基础确认', 'analysis', 'reasoning', 'safe', 'recap', 'theater', 'parallel_world']

  for (const tagName of hiddenBlockTags) {
    output = stripHiddenBlocks(output, tagName)
  }

  for (const tagName of ['content', 'additional_settings', 'chathistory', 'interactive_input']) {
    output = stripWrapperTags(output, tagName)
  }

  output = output.replace(/<\|no-trans\|>/gi, '')
  output = output.replace(/\r/g, '')
  output = applyRegexScripts(output, scripts, {
    phase: 'output',
    depth: 0,
    includeMarkdownOnly: false,
  })

  // Some imported presets prepend control tags during output-phase regex without closing them.
  // Strip the wrapper itself here while keeping the正文 content intact.
  for (const tagName of hiddenBlockTags) {
    output = stripWrapperTags(output, tagName)
  }

  output = stripThinkingMarkers(output)
  output = extractStructuredVisibleContent(output) ?? output

  // Some presets return structured JSON with thinking/content keys. Pull the real正文 out,
  // then run the lightweight cleanup pass again on the extracted string.
  output = stripThinkingMarkers(stripHtmlComments(output))
  for (const tagName of hiddenBlockTags) {
    output = stripHiddenBlocks(output, tagName)
    output = stripWrapperTags(output, tagName)
  }
  for (const tagName of ['content', 'additional_settings', 'chathistory', 'interactive_input']) {
    output = stripWrapperTags(output, tagName)
  }
  output = output.replace(/<\|no-trans\|>/gi, '')
  output = output.replace(/\r/g, '')
  return output.trimStart()
}
