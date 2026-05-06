/**
 * Composable for detecting and converting markdown pasted as plain text
 * into Tiptap-compatible HTML, preserving structure like headings, lists,
 * blockquotes, code blocks, tables, and inline formatting.
 *
 * P1 enhancement: added table support and deep nested list (indent-based) support.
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
  return /(^|\n)(#{1,6}\s|\*\*[^*]|\*[^*]|[-*+]\s|\d+\.\s|>\s|```|`[^`]+`|---|\|.*\|)/m.test(text)
}

/**
 * Parse a markdown table line into cells.
 */
function parseTableRow(line: string): string[] {
  return line
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim())
}

/**
 * Check if a line is a markdown table separator (e.g. |---|---|).
 */
function isTableSeparator(line: string): boolean {
  return /^\|?[\s:]*-{3,}[\s:]*(\|[\s:]*-{3,}[\s:]*)+\|?$/.test(line)
}

/**
 * Detect table alignments from separator row.
 */
function parseTableAlignments(sepLine: string): string[] {
  return parseTableRow(sepLine).map((cell) => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    if (left && right) return 'center'
    if (right) return 'right'
    return 'left'
  })
}

/**
 * Determine list indentation level from leading whitespace.
 * Each 2 spaces = one indent level.
 */
function listIndentLevel(line: string): number {
  const match = line.match(/^(\s*)/)
  if (!match) return 0
  return Math.floor(match[1].length / 2)
}

/**
 * Line type enum for the parser state machine.
 */
type LineType =
  | 'heading'
  | 'blockquote'
  | 'ul'
  | 'ol'
  | 'table-sep'
  | 'table-row'
  | 'hr'
  | 'code-fence'
  | 'empty'
  | 'text'

function classifyLine(line: string): LineType {
  const trimmed = line.trim()
  if (trimmed.startsWith('```')) return 'code-fence'
  if (/^-{3,}$/.test(trimmed)) return 'hr'
  if (/^#{1,6}\s/.test(trimmed)) return 'heading'
  if (trimmed.startsWith('> ')) return 'blockquote'
  if (isTableSeparator(line)) return 'table-sep'
  if (/^\|/.test(trimmed) || /^[^|]+\|/.test(trimmed)) return 'table-row'
  if (/^\s*\d+\.\s/.test(trimmed)) return 'ol'
  if (/^\s*[-*+]\s/.test(trimmed)) return 'ul'
  if (trimmed === '') return 'empty'
  return 'text'
}

/**
 * Convert markdown-flavored plain text to basic HTML.
 * Handles: headings, unordered/ordered lists (deep nested via indent),
 * blockquotes, horizontal rules, code blocks, tables, and inline bold/italic/code.
 */
function mdToHtml(text: string): string {
  const lines = text.replace(/\r/g, '').split('\n')
  const result: string[] = []
  let inCodeBlock = false
  let codeBlockContent: string[] = []

  // List stack: each entry is { tag: 'ul'|'ol', indent: number }
  const listStack: { tag: string; indent: number }[] = []

  // Table state
  let tableRows: string[][] = []
  let tableAligns: string[] = []

  function flushTable() {
    if (tableRows.length === 0) return
    const header = tableRows[0]
    const body = tableRows.slice(1)
    result.push('<table><thead><tr>')
    for (let i = 0; i < header.length; i++) {
      const align = tableAligns[i] ? ` style="text-align:${tableAligns[i]}"` : ''
      result.push(`<th${align}>${processInlineMd(header[i])}</th>`)
    }
    result.push('</tr></thead><tbody>')
    for (const row of body) {
      result.push('<tr>')
      for (let i = 0; i < header.length; i++) {
        const align = tableAligns[i] ? ` style="text-align:${tableAligns[i]}"` : ''
        result.push(`<td${align}>${processInlineMd(row[i] ?? '')}</td>`)
      }
      result.push('</tr>')
    }
    result.push('</tbody></table>')
    tableRows = []
    tableAligns = []
  }

  function closeListsToLevel(targetIndent: number) {
    while (listStack.length > 0 && listStack[listStack.length - 1].indent >= targetIndent) {
      const popped = listStack.pop()!
      result.push(`</${popped.tag}>`)
    }
  }

  function ensureListLevel(type: 'ul' | 'ol', indent: number) {
    // Close deeper lists first
    closeListsToLevel(indent)

    // Check if we need to open a new list at this level
    const top = listStack[listStack.length - 1]
    if (!top || top.indent < indent || top.tag !== type) {
      result.push(`<${type}>`)
      listStack.push({ tag: type, indent })
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const type = classifyLine(line)

    // Fenced code block
    if (type === 'code-fence') {
      if (inCodeBlock) {
        flushTable()
        closeListsToLevel(0)
        result.push(
          `<pre><code>${escapeHtml(codeBlockContent.join('\n'))}</code></pre>`,
        )
        codeBlockContent = []
        inCodeBlock = false
      } else {
        flushTable()
        closeListsToLevel(0)
        inCodeBlock = true
      }
      continue
    }

    if (inCodeBlock) {
      codeBlockContent.push(line)
      continue
    }

    // Horizontal rule
    if (type === 'hr') {
      flushTable()
      closeListsToLevel(0)
      result.push('<hr />')
      continue
    }

    // Table separator
    if (type === 'table-sep') {
      tableAligns = parseTableAlignments(line)
      continue
    }

    // Table row
    if (type === 'table-row') {
      closeListsToLevel(0)
      tableRows.push(parseTableRow(line))
      // Peek ahead: if next line is NOT a table row and not separator, flush
      const nextType = i + 1 < lines.length ? classifyLine(lines[i + 1]) : null
      if (nextType !== 'table-row' && nextType !== 'table-sep') {
        flushTable()
      }
      continue
    }

    // Heading
    if (type === 'heading') {
      flushTable()
      closeListsToLevel(0)
      const match = line.match(/^(#{1,6})\s+(.+)/)!
      const level = Math.min(match[1].length, 6)
      result.push(`<h${level}>${processInlineMd(match[2])}</h${level}>`)
      continue
    }

    // Blockquote
    if (type === 'blockquote') {
      flushTable()
      closeListsToLevel(0)
      result.push(`<blockquote><p>${processInlineMd(line.slice(2))}</p></blockquote>`)
      continue
    }

    // Unordered list (with indent detection)
    if (type === 'ul') {
      flushTable()
      const indent = listIndentLevel(line)
      const match = line.match(/^\s*[-*+]\s+(.+)/)!
      ensureListLevel('ul', indent)
      result.push(`<li>${processInlineMd(match[1])}</li>`)
      continue
    }

    // Ordered list (with indent detection)
    if (type === 'ol') {
      flushTable()
      const indent = listIndentLevel(line)
      const match = line.match(/^\s*\d+\.\s+(.+)/)!
      ensureListLevel('ol', indent)
      result.push(`<li>${processInlineMd(match[1])}</li>`)
      continue
    }

    // Empty line
    if (type === 'empty') {
      flushTable()
      closeListsToLevel(0)
      continue
    }

    // Regular paragraph content
    flushTable()
    closeListsToLevel(0)
    result.push(`<p>${processInlineMd(line)}</p>`)
  }

  // Close any open structures
  flushTable()
  closeListsToLevel(0)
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

    // We return false here and let the editor's transformPastedText handle it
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
