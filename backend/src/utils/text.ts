const htmlEntityMap: Record<string, string> = {
  '&nbsp;': ' ',
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
}

export function htmlToPlainText(text: string) {
  const normalized = text
    .replace(/\r/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p>/gi, '\n\n')
    .replace(/<\/?(p|div|section|article|blockquote|ul|ol|li|h[1-6])[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(nbsp|lt|gt|amp|quot|#39);/g, (entity) => htmlEntityMap[entity] ?? entity)
    .replace(/\n{3,}/g, '\n\n')

  return normalized.trim()
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function plainTextToHtml(text: string) {
  const normalized = text.replace(/\r/g, '').trim()
  if (!normalized) {
    return '<p></p>'
  }

  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br />')}</p>`)
    .join('')
}

export function countChineseWords(text: string) {
  return [...htmlToPlainText(text).replace(/\s+/g, '')].length
}

export function estimateTokens(text: string) {
  const normalized = htmlToPlainText(text)
  if (!normalized.trim()) {
    return 0
  }

  return Math.max(1, Math.ceil(normalized.length / 3.6))
}

export function clipText(text: string, maxLength: number) {
  const normalized = htmlToPlainText(text)
  if (normalized.length <= maxLength) {
    return normalized
  }

  return `${normalized.slice(0, maxLength)}...`
}
