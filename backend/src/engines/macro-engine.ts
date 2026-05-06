import type { CharacterDto, PromptContext, WorldEntryDto, NovelEventDto } from '../types/domain.js'
import { clipText, htmlToPlainText } from '../utils/text.js'

const MAX_MACRO_ROUNDS = 12

interface MacroSegmentText {
  type: 'text'
  value: string
}

interface MacroSegmentToken {
  type: 'macro'
  value: string
}

type MacroSegment = MacroSegmentText | MacroSegmentToken

interface MacroState {
  vars: Map<string, string>
  context: PromptContext
}

export function formatWorldEntries(entries: WorldEntryDto[]) {
  return entries
    .map((entry) => `${entry.name}（${entry.category}）\n${entry.content}`)
    .join('\n\n')
}

export function formatCharacters(entries: CharacterDto[], labels: Map<string, string>) {
  return entries
    .map((entry) => {
      const extraDetails = Object.entries(entry.extraProfile)
        .map(([key, value]) => {
          const label = labels.get(key) ?? key
          return value ? `${label}：${value}` : ''
        })
        .filter(Boolean)
        .join('；')

      return [
        entry.name,
        entry.aliases.length > 0 ? `别名：${entry.aliases.join('、')}` : '',
        entry.description ? `描述：${entry.description}` : '',
        entry.personality ? `性格：${entry.personality}` : '',
        entry.arcSummary ? `人物线：${entry.arcSummary}` : '',
        extraDetails,
      ]
        .filter(Boolean)
        .join('；')
    })
    .join('\n')
}

export function formatCharacterPersonality(entries: CharacterDto[]) {
  return entries
    .map((entry) => [entry.name, entry.personality].filter(Boolean).join('：'))
    .filter(Boolean)
    .join('\n')
}

export function formatEvents(entries: NovelEventDto[]) {
  return entries
    .map((entry) => `${entry.title}\n${entry.summary}${entry.keywords.length > 0 ? `\n标签：${entry.keywords.join('、')}` : ''}`)
    .join('\n\n')
}

export function formatPreviousChapters(context: PromptContext) {
  return context.previousChapters
    .slice(-3)
    .map((chapter) => `${chapter.title}\n${htmlToPlainText(chapter.content).slice(0, 1600)}`)
    .join('\n\n')
}

export function formatPreviousChapterSummary(context: PromptContext) {
  return context.previousChapters
    .slice(-3)
    .map((chapter) => `${chapter.title}：${htmlToPlainText(chapter.content).slice(0, 220)}`)
    .join('\n')
}

export function formatScenario(context: PromptContext) {
  return [
    `作品：${context.novel.title}`,
    context.novel.description ? `简介：${context.novel.description}` : '',
    `当前章节：${context.chapter.title}`,
    context.chapter.plotDirective ? `剧情指导：${context.chapter.plotDirective}` : '',
    context.selection ? `当前选区：${context.selection}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

export function formatChapterBrief(context: PromptContext) {
  return [
    `章节：${context.chapter.title}`,
    `目标字数：${context.wordTarget ?? context.novel.wordCountTarget}`,
    context.chapter.plotDirective ? `剧情指导：${context.chapter.plotDirective}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

function formatStyleGuide(styleGuide: string) {
  const normalized = styleGuide.trim()
  if (!normalized) {
    return ''
  }

  return clipText(normalized, 2200)
}

function tokenizeMacroTemplate(template: string) {
  const segments: MacroSegment[] = []
  let cursor = 0

  while (cursor < template.length) {
    const macroStart = template.indexOf('{{', cursor)
    if (macroStart < 0) {
      segments.push({
        type: 'text',
        value: template.slice(cursor),
      })
      break
    }

    if (macroStart > cursor) {
      segments.push({
        type: 'text',
        value: template.slice(cursor, macroStart),
      })
    }

    let depth = 1
    let pointer = macroStart + 2
    while (pointer < template.length) {
      if (template.startsWith('{{', pointer)) {
        depth += 1
        pointer += 2
        continue
      }

      if (template.startsWith('}}', pointer)) {
        depth -= 1
        if (depth === 0) {
          segments.push({
            type: 'macro',
            value: template.slice(macroStart + 2, pointer),
          })
          cursor = pointer + 2
          break
        }

        pointer += 2
        continue
      }

      pointer += 1
    }

    if (depth !== 0) {
      segments.push({
        type: 'text',
        value: template.slice(macroStart),
      })
      break
    }
  }

  return segments
}

function splitMacroArgs(body: string) {
  const parts: string[] = []
  let current = ''
  let depth = 0
  let index = 0

  while (index < body.length) {
    if (body.startsWith('{{', index)) {
      depth += 1
      current += '{{'
      index += 2
      continue
    }

    if (body.startsWith('}}', index) && depth > 0) {
      depth -= 1
      current += '}}'
      index += 2
      continue
    }

    if (body.startsWith('::', index) && depth === 0) {
      parts.push(current)
      current = ''
      index += 2
      continue
    }

    current += body[index] ?? ''
    index += 1
  }

  parts.push(current)
  return parts
}

function buildMacroValues(context: PromptContext) {
  const characterFieldLabels = new Map(context.novel.characterTemplate.map((field) => [field.key, field.label]))
  const characters = context.characters.slice(0, 16)
  const worldEntries = context.worldEntries.slice(0, 16)
  const events = context.events.slice(0, 16)
  const authorName = context.authorName ?? '作者'
  const assistantName = context.assistantName ?? characters[0]?.name ?? '助手'
  const currentContent = context.currentContent ?? htmlToPlainText(context.chapter.content)

  return {
    user: authorName,
    author: authorName,
    char: characters[0]?.name ?? '主角',
    assistant: assistantName,
    bot: assistantName,
    novel_title: context.novel.title,
    novel_description: context.novel.description,
    chapter_title: context.chapter.title,
    chapter_num: String(context.chapter.orderIndex),
    prev_chapter_summary: formatPreviousChapterSummary(context),
    prev_chapters_content: formatPreviousChapters(context),
    plot_directive: context.chapter.plotDirective,
    world_context: formatWorldEntries(worldEntries),
    world_info: formatWorldEntries(worldEntries),
    worldbook: formatWorldEntries(worldEntries),
    character_context: formatCharacters(characters, characterFieldLabels),
    character_cards: formatCharacters(characters, characterFieldLabels),
    event_context: formatEvents(events),
    event_library: formatEvents(events),
    scenario: formatScenario(context),
    chapter_brief: formatChapterBrief(context),
    style_guide: formatStyleGuide(context.novel.styleGuide),
    current_content: currentContent,
    selection: context.selection ?? '',
    word_target: String(context.wordTarget ?? context.novel.wordCountTarget),
    lastUserMessage: context.userMessage ?? '',
    input: context.userMessage ?? '',
  } satisfies Record<string, string>
}

function executeMacro(body: string, state: MacroState, round: number): string {
  const normalized = body.trim()
  const macroValues = buildMacroValues(state.context)

  if (!normalized) {
    return ''
  }

  if (normalized === 'trim') {
    return ''
  }

  if (normalized.startsWith('//')) {
    return ''
  }

  if (normalized.startsWith('setvar::')) {
    const [, key = '', ...rest] = splitMacroArgs(normalized)
    const rawValue = rest.join('::')
    const renderedValue = renderMacroText(rawValue, state.context, state.vars, round + 1)
    state.vars.set(key.trim(), renderedValue)
    return ''
  }

  if (normalized.startsWith('addvar::')) {
    const [, key = '', ...rest] = splitMacroArgs(normalized)
    const rawValue = rest.join('::')
    const renderedValue = renderMacroText(rawValue, state.context, state.vars, round + 1)
    state.vars.set(key.trim(), `${state.vars.get(key.trim()) ?? ''}${renderedValue}`)
    return ''
  }

  if (normalized.startsWith('getvar::')) {
    const [, key = ''] = splitMacroArgs(normalized)
    return state.vars.get(key.trim()) ?? ''
  }

  if (state.vars.has(normalized)) {
    return state.vars.get(normalized) ?? ''
  }

  if (normalized in macroValues) {
    return macroValues[normalized as keyof typeof macroValues]
  }

  return `{{${body}}}`
}

export function renderMacroText(
  template: string,
  context: PromptContext,
  initialVars?: Map<string, string>,
  round = 0,
): string {
  if (!template || round > MAX_MACRO_ROUNDS) {
    return template
  }

  const state: MacroState = {
    vars: initialVars ?? new Map<string, string>(),
    context,
  }
  let trimOutput = false
  const output = tokenizeMacroTemplate(template)
    .map((segment) => {
      if (segment.type === 'text') {
        return segment.value
      }

      if (segment.value.trim() === 'trim') {
        trimOutput = true
      }

      return executeMacro(segment.value, state, round)
    })
    .join('')

  const normalizedOutput = trimOutput ? output.trim() : output
  if (normalizedOutput.includes('{{') && normalizedOutput !== template) {
    return renderMacroText(normalizedOutput, context, state.vars, round + 1)
  }

  return normalizedOutput
}
