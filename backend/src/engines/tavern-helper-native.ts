import type { HelperDiagnostic, HelperScriptMeta, ParsedPreset, PromptMessage } from '../types/domain.js'

type PromptRole = PromptMessage['role']

interface NativeStopRule {
  scriptId: string
  scriptName: string
  pattern: RegExp | null
}

interface SquashNearbySettings {
  delimiter: string
  stopString: string
  chatHistoryType: 'squash_nearby' | 'squash_into_one'
  squashRole: PromptRole
  userPrefix: string
  userSuffix: string
  assistantPrefix: string
  assistantSuffix: string
  systemPrefix: string
  systemSuffix: string
  placeholders: string[]
}

function asRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function readString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function readBoolean(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function readPromptRole(value: unknown, fallback: PromptRole): PromptRole {
  return value === 'system' || value === 'user' || value === 'assistant' ? value : fallback
}

function trimBlankLines(text: string) {
  return text
    .split('\n')
    .filter((line, index, lines) => {
      if (line.trim()) {
        return true
      }

      const hasContentBefore = lines.slice(0, index).some((item) => item.trim())
      const hasContentAfter = lines.slice(index + 1).some((item) => item.trim())
      return hasContentBefore && hasContentAfter
    })
    .join('\n')
}

function mergeAdjacentMessages(messages: PromptMessage[], delimiter: string) {
  const merged: PromptMessage[] = []

  for (const message of messages) {
    const content = String(message.content ?? '')
    if (!content.trim()) {
      continue
    }

    const previous = merged[merged.length - 1]
    if (previous?.role === message.role) {
      previous.content = `${previous.content}${delimiter}${content}`
      continue
    }

    merged.push({
      role: message.role,
      content,
    })
  }

  return merged
}

function parseBareImportUrl(content: string) {
  const match = content.trim().match(/^import\s+['"]([^'"]+)['"]\s*;?\s*$/)
  return match?.[1] ?? null
}

function compileStopPattern(raw: string) {
  const value = raw.trim()
  if (!value) {
    return null
  }

  const regexMatch = value.match(/^\/([\s\S]+)\/([a-z]*)$/i)
  if (!regexMatch) {
    return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  }

  try {
    let flags = regexMatch[2] ?? ''
    flags = flags.replace(/g/g, '')
    if (!flags.includes('i')) {
      flags += 'i'
    }
    return new RegExp(regexMatch[1] ?? '', flags)
  } catch {
    return null
  }
}

function buildSquashSettings(script: HelperScriptMeta) {
  const importUrl = parseBareImportUrl(script.content)
  if (!importUrl || !importUrl.includes('/压缩相邻消息/')) {
    return null
  }

  const data = asRecord(script.data)
  if (!data) {
    return null
  }

  const delimiter = asRecord(data.delimiter)
  const chatHistory = asRecord(data.chat_history)
  const depthInjection = asRecord(data.depth_injection)
  const above = asRecord(depthInjection?.above)
  const below = asRecord(depthInjection?.below)

  const placeholders = [above, below]
    .filter((item) => readBoolean(item?.enabled, false) && readString(item?.type) === 'placeholder')
    .map((item) => readString(item?.placeholder))
    .filter(Boolean)

  return {
    delimiter: readString(delimiter?.value, '\n\n') || '\n\n',
    stopString: readString(data.stop_string),
    chatHistoryType:
      readString(chatHistory?.type) === 'squash_nearby' ? ('squash_nearby' as const) : ('squash_into_one' as const),
    squashRole: readPromptRole(chatHistory?.squash_role, 'assistant'),
    userPrefix: readString(chatHistory?.user_prefix),
    userSuffix: readString(chatHistory?.user_suffix),
    assistantPrefix: readString(chatHistory?.assistant_prefix),
    assistantSuffix: readString(chatHistory?.assistant_suffix),
    systemPrefix: readString(chatHistory?.system_prefix),
    systemSuffix: readString(chatHistory?.system_suffix),
    placeholders,
  } satisfies SquashNearbySettings
}

function wrapHistoryMessage(message: PromptMessage, settings: SquashNearbySettings) {
  const prefix =
    message.role === 'user'
      ? settings.userPrefix
      : message.role === 'assistant'
        ? settings.assistantPrefix
        : settings.systemPrefix
  const suffix =
    message.role === 'user'
      ? settings.userSuffix
      : message.role === 'assistant'
        ? settings.assistantSuffix
        : settings.systemSuffix

  let content = trimBlankLines(message.content)
  if (!content.trim()) {
    return null
  }

  if (prefix && !content.includes(prefix)) {
    content = `${prefix}${content}`
  }
  if (suffix && !content.includes(suffix)) {
    content = `${content}${suffix}`
  }

  return {
    role: settings.squashRole,
    content,
  } satisfies PromptMessage
}

function replacePlaceholders(messages: PromptMessage[], placeholders: string[]) {
  if (placeholders.length === 0) {
    return messages
  }

  return messages.map((message) => {
    let content = message.content
    for (const placeholder of placeholders) {
      content = content.replaceAll(placeholder, '')
    }

    return {
      role: message.role,
      content,
    } satisfies PromptMessage
  })
}

function findHistoryRange(messages: PromptMessage[]) {
  const startIndex = messages.findIndex((message) => message.content.includes('<dream_history>'))
  if (startIndex < 0) {
    return null
  }

  const endIndex = messages.findIndex((message, index) => index > startIndex && message.content.includes('</dream_history>'))
  if (endIndex < 0 || endIndex <= startIndex) {
    return null
  }

  return {
    startIndex,
    endIndex,
  }
}

function applySquashNearbyTransform(messages: PromptMessage[], settings: SquashNearbySettings) {
  const replacedMessages = replacePlaceholders(messages, settings.placeholders)
  const historyRange = findHistoryRange(replacedMessages)

  if (!historyRange) {
    return mergeAdjacentMessages(replacedMessages, settings.delimiter)
  }

  const beforeHistory = replacedMessages.slice(0, historyRange.startIndex + 1)
  const historyMessages = replacedMessages
    .slice(historyRange.startIndex + 1, historyRange.endIndex)
    .map((message) => ({
      role: message.role,
      content: trimBlankLines(message.content),
    }))
    .filter((message) => message.content.trim())
  const afterHistory = replacedMessages.slice(historyRange.endIndex)

  const nextHistory =
    settings.chatHistoryType === 'squash_into_one'
      ? (() => {
          const wrapped = historyMessages
            .map((message) => wrapHistoryMessage(message, settings))
            .filter((message): message is PromptMessage => message !== null)
          if (wrapped.length === 0) {
            return []
          }

          return [
            {
              role: settings.squashRole,
              content: wrapped.map((message) => message.content).join(settings.delimiter),
            } satisfies PromptMessage,
          ]
        })()
      : mergeAdjacentMessages(historyMessages, settings.delimiter)

  return mergeAdjacentMessages([...beforeHistory, ...nextHistory, ...afterHistory], settings.delimiter)
}

function buildNativeDiagnostic(script: HelperScriptMeta): HelperDiagnostic {
  return {
    scriptId: script.id,
    scriptName: script.name,
    error: '检测到模块脚本，已改用灵境内置兼容层执行。',
    level: 'info',
  }
}

function buildNativeStopRule(script: HelperScriptMeta, settings: SquashNearbySettings): NativeStopRule {
  return {
    scriptId: script.id,
    scriptName: script.name,
    pattern: compileStopPattern(settings.stopString),
  }
}

export function isNativeCompatibleHelperScript(script: HelperScriptMeta) {
  return buildSquashSettings(script) !== null
}

export function createNativeCompatibilityDiagnostic(script: HelperScriptMeta) {
  const settings = buildSquashSettings(script)
  return settings ? buildNativeDiagnostic(script) : null
}

export function applyNativePromptCompatibility(input: {
  preset: ParsedPreset
  messages: PromptMessage[]
  diagnostics?: HelperDiagnostic[]
}) {
  let nextMessages = input.messages.map((message) => ({
    role: message.role,
    content: message.content,
  }))

  for (const script of input.preset.lingjingContext.helperScripts.filter((item) => item.enabled)) {
    const settings = buildSquashSettings(script)
    if (!settings) {
      continue
    }

    try {
      nextMessages = applySquashNearbyTransform(nextMessages, settings)
    } catch (error) {
      input.diagnostics?.push({
        scriptId: script.id,
        scriptName: script.name,
        error: error instanceof Error ? error.message : String(error),
        level: 'warning',
      })
    }
  }

  return nextMessages
}

export function collectNativeStopRules(input: { preset: ParsedPreset }) {
  const rules: NativeStopRule[] = []

  for (const script of input.preset.lingjingContext.helperScripts.filter((item) => item.enabled)) {
    const settings = buildSquashSettings(script)
    if (!settings) {
      continue
    }

    rules.push(buildNativeStopRule(script, settings))
  }

  return rules
}

export function applyNativeStopRules(text: string, stopRules: NativeStopRule[]) {
  let earliestMatchIndex = -1

  for (const rule of stopRules) {
    if (!rule.pattern) {
      continue
    }

    rule.pattern.lastIndex = 0
    const match = rule.pattern.exec(text)
    if (!match || match.index < 0) {
      continue
    }

    if (earliestMatchIndex < 0 || match.index < earliestMatchIndex) {
      earliestMatchIndex = match.index
    }
  }

  return earliestMatchIndex >= 0 ? text.slice(0, earliestMatchIndex) : text
}
