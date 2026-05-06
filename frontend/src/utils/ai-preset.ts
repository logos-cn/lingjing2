import type { ParsedPreset, PromptModule } from '../types/models'

type RawJson = Record<string, unknown>
type RawPrompt = Record<string, unknown>

function asRecord(value: unknown): RawJson | null {
  return typeof value === 'object' && value !== null ? (value as RawJson) : null
}

function cloneRawJson(rawJson: RawJson) {
  return JSON.parse(JSON.stringify(rawJson)) as RawJson
}

function getRawPrompts(rawJson: RawJson) {
  return Array.isArray(rawJson.prompts)
    ? rawJson.prompts.filter((item): item is RawPrompt => typeof item === 'object' && item !== null)
    : []
}

function rawPromptId(prompt: RawPrompt) {
  return String(prompt.identifier ?? prompt.id ?? '')
}

function normalizeText(text: string) {
  return text.replace(/\s+/g, ' ').trim()
}

export function summarizePromptContent(text: string) {
  const normalized = normalizeText(text)
  if (!normalized) {
    return '这个模块当前没有正文内容，通常是占位标记或运行时注入点。'
  }

  return normalized.length > 96 ? `${normalized.slice(0, 96)}…` : normalized
}

export function describePromptModule(module: PromptModule) {
  if (module.marker) {
    if (module.id === 'worldInfoBefore' || module.id === 'worldInfoAfter') {
      return '酒馆世界书占位点。运行时会在这里接入灵境世界书或事件资料。'
    }

    if (module.id === 'charDescription' || module.id === 'charPersonality') {
      return '酒馆角色占位点。运行时会在这里接入灵境角色卡资料。'
    }

    if (module.id === 'chatHistory' || module.id === 'dialogueExamples') {
      return '酒馆上下文占位点。运行时会在这里接入最近章节与当前正文。'
    }

    return '这是酒馆预设里的占位模块，真正内容会在运行时注入。'
  }

  if (module.role === 'system') {
    return '系统层写作约束，会稳定影响整体风格、规则和输出边界。'
  }

  if (module.role === 'assistant') {
    return '助手示例层内容，通常用于语气预填、结构约束或样例输出。'
  }

  return '用户任务层内容，通常用于放章节目标、当前输入和本轮写作要求。'
}

export function sortPromptModules(parsedConfig: ParsedPreset) {
  const order = parsedConfig.promptOrderEntries.length > 0 ? parsedConfig.promptOrderEntries : parsedConfig.promptOrder.map((identifier) => ({ identifier, enabled: true }))
  const seen = new Set<string>()
  const ordered = order
    .map((entry) => {
      const module = parsedConfig.promptMap[entry.identifier]
      if (!module || seen.has(module.id)) {
        return null
      }

      seen.add(module.id)
      return module
    })
    .filter((item): item is PromptModule => Boolean(item))

  return [...ordered, ...parsedConfig.prompts.filter((module) => !seen.has(module.id))]
}

export function setPromptEnabled(rawJson: RawJson, moduleId: string, enabled: boolean) {
  const nextRawJson = cloneRawJson(rawJson)
  const prompts = getRawPrompts(nextRawJson).map((prompt) =>
    rawPromptId(prompt) === moduleId
      ? {
          ...prompt,
          enabled,
        }
      : prompt,
  )

  nextRawJson.prompts = prompts

  if (Array.isArray(nextRawJson.prompt_order)) {
    nextRawJson.prompt_order = nextRawJson.prompt_order.map((item) => {
      if (typeof item === 'string') {
        return item
      }

      const record = asRecord(item)
      if (!record) {
        return item
      }

      if (Array.isArray(record.order)) {
        return {
          ...record,
          order: record.order.map((entry) => {
            const orderEntry = asRecord(entry)
            if (!orderEntry) {
              return entry
            }

            if (String(orderEntry.identifier ?? orderEntry.id ?? '') !== moduleId) {
              return entry
            }

            return {
              ...orderEntry,
              enabled,
            }
          }),
        }
      }

      if (String(record.identifier ?? record.id ?? '') !== moduleId) {
        return item
      }

      return {
        ...record,
        enabled,
      }
    })
  }

  return nextRawJson
}

export function setPromptContent(rawJson: RawJson, moduleId: string, content: string) {
  const nextRawJson = cloneRawJson(rawJson)
  nextRawJson.prompts = getRawPrompts(nextRawJson).map((prompt) =>
    rawPromptId(prompt) === moduleId
      ? {
          ...prompt,
          content,
        }
      : prompt,
  )

  return nextRawJson
}

export function setLingjingSourceEnabled(
  rawJson: RawJson,
  input: {
    key: string
    label: string
    description: string
    enabled: boolean
  },
) {
  const nextRawJson = cloneRawJson(rawJson)
  const extensions = asRecord(nextRawJson.extensions) ?? {}
  const lingjing = asRecord(extensions.lingjing) ?? {}
  const currentSources = Array.isArray(lingjing.sources)
    ? lingjing.sources.map((item) => (asRecord(item) ? item : null)).filter((item): item is RawJson => Boolean(item))
    : []

  const existingIndex = currentSources.findIndex((item) => String(item.key ?? '') === input.key)
  const nextSource = {
    key: input.key,
    label: input.label,
    description: input.description,
    enabled: input.enabled,
  }

  if (existingIndex >= 0) {
    currentSources[existingIndex] = {
      ...currentSources[existingIndex],
      ...nextSource,
    }
  } else {
    currentSources.push(nextSource)
  }

  nextRawJson.extensions = {
    ...extensions,
    lingjing: {
      ...lingjing,
      sources: currentSources,
    },
  }

  return nextRawJson
}

export function describeRegexPlacement(placement: Array<1 | 2>) {
  if (placement.includes(1) && placement.includes(2)) {
    return '同时作用于提示词与模型输出'
  }

  if (placement.includes(1)) {
    return '只作用于提示词阶段'
  }

  return '只作用于模型输出阶段'
}

export function detectImportedPresetName(rawJson: RawJson, fallbackName: string) {
  const candidateKeys = ['name', 'preset_name', 'title']
  for (const key of candidateKeys) {
    const value = rawJson[key]
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }

  return fallbackName.replace(/\.json$/i, '').replace(/\.preset$/i, '').trim() || '导入预设'
}
