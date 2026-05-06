/**
 * Composable for detecting and converting markdown pasted as plain text
 * into Tiptap-compatible HTML, preserving structure like headings, lists,
 * blockquotes, code blocks, and inline formatting.
 */

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function processInlineMd(text: string): string {
  let result = escapeHtml(text)
  // bold **text**
  result = result.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  // italic *text* (but not **)
  result = result.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>')
  // inline code `text`
  result = result.replace(/`([^`]+)`/g, '<code>$1</code>')
  return result
}

/**
 * Detect if plain text contains markdown-style syntax.
 */
function hasMdSyntax(text: string): boolean {
  return /(^|\n)(#{1,6}\s|\*\*[^*]|\*[^*]|[-*+]\s|\d+\.\s|>\s|```|`[^`]+`|---)/m.test(text)
}

/**
 * Convert markdown-flavored plain text to basic HTML.
 * Handles: headings, unordered/ordered lists, blockquotes,
 * horizontal rules, code blocks, and inline bold/italic/code.
 */
function mdToHtml(text: string): string {
  const lines = text.replace(/\r/g, '').split('\n')
  const result: string[] = []
  let inCodeBlock = false
  let codeBlockContent: string[] = []
  let inUl = false
  let inOl = false

  function closeLists() {
    if (inUl) {
      result.push('</ul>')
      inUl = false
    }
    if (inOl) {
      result.push('</ol>')
      inOl = false
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    // Fenced code block
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        result.push(
          `<pre><code>${escapeHtml(codeBlockContent.join('\n'))}</code></pre>`,
        )
        codeBlockContent = []
        inCodeBlock = false
      } else {
        closeLists()
        inCodeBlock = true
      }
      continue
    }

    if (inCodeBlock) {
      codeBlockContent.push(line)
      continue
    }

    // Horizontal rule
    if (/^-{3,}$/.test(line.trim())) {
      closeLists()
      result.push('<hr />')
      continue
    }

    // Heading
    const headingMatch = line.match(/^(#{1,6})\s+(.+)/)
    if (headingMatch) {
      closeLists()
      const level = Math.min(headingMatch[1].length, 6)
      result.push(`<h${level}>${processInlineMd(headingMatch[2])}</h${level}>`)
      continue
    }

    // Blockquote
    if (line.startsWith('> ')) {
      closeLists()
      result.push(`<blockquote><p>${processInlineMd(line.slice(2))}</p></blockquote>`)
      continue
    }

    // Unordered list
    const ulMatch = line.match(/^\s*[-*+]\s+(.+)/)
    if (ulMatch) {
      if (inOl) {
        result.push('</ol>')
        inOl = false
      }
      if (!inUl) {
        result.push('<ul>')
        inUl = true
      }
      result.push(`<li>${processInlineMd(ulMatch[1])}</li>`)
      continue
    }

    // Ordered list
    const olMatch = line.match(/^\s*\d+\.\s+(.+)/)
    if (olMatch) {
      if (inUl) {
        result.push('</ul>')
        inUl = false
      }
      // Each ordered list item needs its own <ol> if not consecutive
      // Simple approach: wrap each in its own <ol>
      if (!inOl) {
        result.push('<ol>')
        inOl = true
      }
      result.push(`<li>${processInlineMd(olMatch[1])}</li>`)
      continue
    }

    // Empty line: close lists and create paragraph break
    if (line.trim() === '') {
      closeLists()
      continue
    }

    // Regular paragraph content
    closeLists()
    result.push(`<p>${processInlineMd(line)}</p>`)
  }

  // Close any open structures
  closeLists()
  if (inCodeBlock && codeBlockContent.length > 0) {
    result.push(
      `<pre><code>${escapeHtml(codeBlockContent.join('\n'))}</code></pre>`,
    )
  }

  return result.join('') || '<p></p>'
}

/**
 * Detect markdown-style headings in plain text.
 */
export function detectMarkdownHeadings(text: string): boolean {
  return /(^|\n)#{1,6}\s/m.test(text)
}

/**
 * Enhanced plain-text-to-HTML conversion that preserves
 * markdown-style structures (headings, lists, blockquotes, etc.).
 */
export function plainTextToHtml(text: string): string {
  const normalized = text.replace(/\r/g, '').trim()
  if (!normalized) {
    return '<p></p>'
  }

  // If the text contains HTML tags, return as-is (already structured)
  if (/<\/?[a-z][\s\S]*>/i.test(normalized)) {
    return normalized
  }

  // If it has markdown syntax, use the full converter
  if (hasMdSyntax(normalized)) {
    return mdToHtml(normalized)
  }

  // Simple plain text: split on double newlines into paragraphs
  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br />')}</p>`)
    .join('')
}

/**
 * Plain text fragment to inline HTML (used for appendPlainText / replaceSelectionRange).
 * Handles single-line as inline text, single newlines as <br>, and double newlines as paragraphs.
 */
export function plainTextFragmentToHtml(text: string): string {
  const normalized = text.replace(/\r/g, '')
  if (!normalized) {
    return ''
  }

  if (!normalized.includes('\n')) {
    return escapeHtml(normalized)
  }

  if (!normalized.includes('\n\n')) {
    return escapeHtml(normalized).replace(/\n/g, '<br />')
  }

  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br />')}</p>`)
    .join('')
}

/**
 * Check if a string is already HTML content.
 */
export function isHtmlContent(value: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(value)
}

/**
 * Resolve editor content: preserve existing HTML, convert plain text.
 */
export function resolveEditorContent(value: string): string {
  return isHtmlContent(value) ? value : plainTextToHtml(value)
}

/**
 * Markdown paste handler for Tiptap editorProps.handlePaste.
 * Detects markdown in pasted plain text and converts it to HTML
 * before inserting into the editor.
 */
export function useMarkdownPaste() {
  /**
   * handlePaste callback for Tiptap editorProps.
   * Returns true if markdown paste was handled (preventing default).
   */
  function handlePaste(
    _view: unknown,
    event: ClipboardEvent,
  ): boolean {
    const text = event.clipboardData?.getData('text/plain')
    if (!text) return false

    // Don't interfere with rich text (HTML) paste
    const html = event.clipboardData?.getData('text/html')
    if (html) return false

    if (!hasMdSyntax(text)) return false

    // We return false here and let the editor's transformPastedText handle it,
    // or we can transform the paste slice. Actually, with Tiptap's editorProps,
    // we can use transformPastedText for simpler content transformation.
    return false
  }

  /**
   * Transform pasted text: convert markdown to HTML fragment.
   */
  function transformPastedText(text: string): string {
    if (!hasMdSyntax(text)) return text
    return mdToHtml(text)
  }

  return { handlePaste, transformPastedText }
}
