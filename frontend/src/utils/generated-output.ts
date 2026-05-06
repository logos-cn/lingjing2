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

export function sanitizeGeneratedOutput(text: string) {
  let output = stripThinkingMarkers(stripHtmlComments(text))
  const hiddenBlockTags = ['think', '基础确认', 'analysis', 'reasoning', 'safe', 'recap', 'theater', 'parallel_world']

  for (const tagName of hiddenBlockTags) {
    output = stripHiddenBlocks(output, tagName)
  }

  for (const tagName of ['content', 'additional_settings', 'chathistory', 'interactive_input']) {
    output = stripWrapperTags(output, tagName)
  }

  for (const tagName of hiddenBlockTags) {
    output = stripWrapperTags(output, tagName)
  }

  output = stripThinkingMarkers(output)
  output = extractStructuredVisibleContent(output) ?? output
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
