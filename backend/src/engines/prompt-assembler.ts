import {
  formatCharacterPersonality,
  formatCharacters,
  formatEvents,
  formatPreviousChapterSummary,
  formatPreviousChapters,
  formatScenario,
  formatWorldEntries,
  renderMacroText,
} from './macro-engine.js'
import { parsePreset } from './preset-parser.js'
import { applyRegexScriptsToMessages } from './regex-engine.js'
import { resolveEffectiveWordTarget } from './word-target.js'
import { squashMessages } from './chat-squash.js'
import type {
  LingjingContextSource,
  ParsedPreset,
  PresetDto,
  PromptContext,
  PromptMessage,
  PromptModule,
} from '../types/domain.js'
import { clipText, htmlToPlainText } from '../utils/text.js'

function getActivePreset(preset?: PresetDto | null): ParsedPreset {
  if (preset?.parsedConfig?.prompts?.length) {
    return preset.parsedConfig
  }

  return parsePreset({
    prompts: [
      {
        identifier: 'system',
        name: '系统约束',
        enabled: true,
        role: 'system',
        system_prompt: true,
        injection_position: 0,
        injection_depth: 0,
        injection_order: 100,
        marker: false,
        content: '你是一名中文长篇小说协作写作助手。你只输出可直接进入正文编辑器的中文小说内容。',
      },
      {
        identifier: 'chapter',
        name: '章节任务',
        enabled: true,
        role: 'user',
        system_prompt: false,
        injection_position: 0,
        injection_depth: 0,
        injection_order: 100,
        marker: false,
        content:
          '作品：{{novel_title}}\n章节：{{chapter_title}}\n剧情指导：{{plot_directive}}\n文风规范：{{style_guide}}\n角色资料：{{character_context}}\n世界资料：{{world_context}}\n事件资料：{{event_context}}\n当前正文：{{current_content}}\n目标字数：{{word_target}}\n直接输出正文。',
      },
    ],
    prompt_order: ['system', 'chapter'],
  })
}

function buildActionMessage(
  context: PromptContext,
  action: string,
  userMessage: string | undefined,
  effectiveWordTarget: number | undefined,
) {
  const taskHeader = (() => {
    switch (action) {
      case 'generate_chapter':
        return '当前任务：根据以下信息直接写出本章完整正文。'
      case 'continue_writing':
        return '当前任务：从当前正文结尾继续往下写，保持情节、语气和人物一致。'
      case 'rewrite_selection':
        return '当前任务：重写我选中的这段文字，保持事实不变，只输出改写后的段落。'
      case 'expand_selection':
        return '当前任务：扩写我选中的这段文字，只输出扩写后的段落。'
      case 'polish_selection':
        return '当前任务：润色我选中的这段文字，只输出润色后的段落。'
      case 'chat_assist':
        return '当前任务：回答作者关于本章写作的提问。'
      default:
        return '当前任务：根据作品上下文继续创作。'
    }
  })()

  const taskBody = [
    taskHeader,
    `作品：${context.novel.title}`,
    context.novel.description ? `作品简介：${context.novel.description}` : '',
    context.novel.styleGuide ? `文风规范：\n${clipText(context.novel.styleGuide, 2200)}` : '',
    `章节：${context.chapter.title}`,
    effectiveWordTarget != null ? `目标字数：${effectiveWordTarget}` : '',
    context.chapter.plotDirective ? `剧情指导：${context.chapter.plotDirective}` : '',
    action === 'continue_writing' && context.currentContent
      ? `当前正文末尾：\n${context.currentContent.slice(-1800)}`
      : '',
    (action === 'rewrite_selection' || action === 'expand_selection' || action === 'polish_selection') && context.selection
      ? `选中文本：\n${context.selection}`
      : '',
    userMessage ? `作者补充要求：\n${userMessage}` : '',
    action === 'generate_chapter' || action === 'continue_writing'
      ? '输出要求：直接输出小说正文，不要解释，不要复述要求，不要输出提纲。'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n')

  return taskBody
}

function buildMarkerPromptContent(prompt: PromptModule, context: PromptContext) {
  const characterFieldLabels = new Map(context.novel.characterTemplate.map((field) => [field.key, field.label]))

  switch (prompt.id) {
    case 'worldInfoBefore':
      return formatWorldEntries(context.worldEntries.slice(0, 16))
    case 'worldInfoAfter':
      return formatEvents(context.events.slice(0, 16))
    case 'charDescription':
      return formatCharacters(context.characters.slice(0, 16), characterFieldLabels)
    case 'charPersonality':
      return formatCharacterPersonality(context.characters.slice(0, 16))
    case 'personaDescription':
      return [
        `作者：${context.authorName ?? '作者'}`,
        '当前任务属于长篇小说写作协作，不是闲聊，不是角色扮演游戏。',
        `你需要优先服从作者对章节剧情、角色关系、节奏和篇幅的要求。`,
      ].join('\n')
    case 'scenario':
      return formatScenario(context)
    case 'dialogueExamples':
      return formatPreviousChapterSummary(context)
    case 'chatHistory':
      return [formatPreviousChapters(context), context.currentContent ?? htmlToPlainText(context.chapter.content)]
        .filter(Boolean)
        .join('\n\n')
    default:
      return ''
  }
}

function renderPromptModule(prompt: PromptModule, context: PromptContext) {
  const rawContent = prompt.content || buildMarkerPromptContent(prompt, context)
  return renderMacroText(rawContent, context).trim()
}

function isPromptEnabled(preset: ParsedPreset, promptId: string) {
  const prompt = preset.promptMap[promptId]
  if (!prompt?.enabled) {
    return false
  }

  const orderEntry = preset.promptOrderEntries.find((item) => item.identifier === promptId)
  return orderEntry ? orderEntry.enabled : true
}

function presetUsesSource(preset: ParsedPreset, sourceKey: LingjingContextSource['key']) {
  const identifiers = (() => {
    switch (sourceKey) {
      case 'worldbook':
        return ['worldInfoBefore', 'worldInfoAfter']
      case 'characters':
        return ['charDescription', 'charPersonality']
      case 'previous_chapters':
        return ['chatHistory', 'dialogueExamples']
      case 'chapter_brief':
        return ['scenario']
      case 'novel_meta':
        return ['personaDescription', 'scenario']
      case 'events':
        return []
      default:
        return []
    }
  })()

  return identifiers.some((identifier) => isPromptEnabled(preset, identifier))
}

function buildLingjingSourceContent(
  source: LingjingContextSource,
  context: PromptContext,
  effectiveWordTarget: number | undefined,
) {
  switch (source.key) {
    case 'novel_meta':
      return [
        `作品：${context.novel.title}`,
        context.novel.description ? `简介：${context.novel.description}` : '',
        context.novel.styleGuide ? `文风规范：\n${clipText(context.novel.styleGuide, 2200)}` : '',
        effectiveWordTarget != null ? `目标字数：${effectiveWordTarget}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    case 'chapter_brief':
      return [
        `章节：${context.chapter.title}`,
        effectiveWordTarget != null ? `目标字数：${effectiveWordTarget}` : '',
        context.chapter.plotDirective ? `剧情指导：${context.chapter.plotDirective}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    case 'previous_chapters':
      return [formatPreviousChapterSummary(context), context.currentContent ?? htmlToPlainText(context.chapter.content)]
        .filter(Boolean)
        .join('\n\n')
    case 'worldbook':
      return formatWorldEntries(context.worldEntries.slice(0, 16))
    case 'characters': {
      const characterFieldLabels = new Map(context.novel.characterTemplate.map((field) => [field.key, field.label]))
      return formatCharacters(context.characters.slice(0, 16), characterFieldLabels)
    }
    case 'events':
      return formatEvents(context.events.slice(0, 16))
    default:
      return ''
  }
}

function buildLingjingContextMessages(
  preset: ParsedPreset,
  context: PromptContext,
  effectiveWordTarget: number | undefined,
) {
  return preset.lingjingContext.sources
    .filter((source) => source.enabled && !presetUsesSource(preset, source.key))
    .map<PromptMessage | null>((source) => {
      const content = buildLingjingSourceContent(source, context, effectiveWordTarget).trim()
      if (!content) {
        return null
      }

      return {
        role: 'system' as const,
        content: `${source.label}\n${content}`,
      }
    })
    .filter((item): item is PromptMessage => item !== null)
}

export function assemblePrompt(input: {
  context: PromptContext
  preset?: PresetDto | null
  action: string
  userMessage?: string
}) {
  const preset = getActivePreset(input.preset)
  const effectiveWordTarget = resolveEffectiveWordTarget({
    novelWordCountTarget: input.context.novel.wordCountTarget,
    explicitWordTarget: input.context.wordTarget,
    preset,
  })
  const contextWithAction: PromptContext = {
    ...input.context,
    action: input.action as PromptContext['action'],
    preset: input.context.preset ?? input.preset ?? null,
    userMessage: buildActionMessage(input.context, input.action, input.userMessage, effectiveWordTarget),
  }
  const orderedPromptIds =
    preset.promptOrderEntries.length > 0 ? preset.promptOrderEntries.map((item) => item.identifier) : preset.promptOrder
  const normalMessages: PromptMessage[] = []
  const injectedMessages: Array<{ depth: number; order: number; message: PromptMessage }> = []

  for (const promptId of orderedPromptIds) {
    const prompt = preset.promptMap[promptId]
    if (!prompt || !isPromptEnabled(preset, promptId)) {
      continue
    }

    const rendered = renderPromptModule(prompt, contextWithAction)
    if (!rendered) {
      continue
    }

    const message: PromptMessage = {
      role: prompt.role,
      content: rendered,
    }

    if (prompt.injectionPosition === 1) {
      injectedMessages.push({
        depth: prompt.injectionDepth,
        order: prompt.injectionOrder,
        message,
      })
    } else {
      normalMessages.push(message)
    }
  }

  normalMessages.push(...buildLingjingContextMessages(preset, contextWithAction, effectiveWordTarget))
  normalMessages.push({
    role: 'user',
    content:
      contextWithAction.userMessage ??
      buildActionMessage(input.context, input.action, input.userMessage, effectiveWordTarget),
  })

  injectedMessages
    .sort((left, right) => (left.depth === right.depth ? left.order - right.order : left.depth - right.depth))
    .forEach((item) => {
      const insertIndex = Math.max(1, normalMessages.length - item.depth)
      normalMessages.splice(insertIndex, 0, item.message)
    })

  const regexAppliedMessages = applyRegexScriptsToMessages(normalMessages, preset.regexScripts)
  const maxContext = Number(preset.modelParams.maxContext ?? 16_000)
  const squashed = squashMessages(regexAppliedMessages, maxContext)

  return {
    messages: squashed,
    modelParams: preset.modelParams,
    preset,
  }
}
