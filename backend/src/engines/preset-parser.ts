import type {
  HelperScriptMeta,
  LingjingContextSource,
  ParsedPreset,
  PromptModule,
  PromptOrderEntry,
  RegexScript,
} from '../types/domain.js'

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function asRecordArray(value: unknown) {
  return Array.isArray(value) ? value.map(asRecord).filter((item): item is Record<string, unknown> => Boolean(item)) : []
}

function sanitizeText(value: string) {
  return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function flattenScriptTree(input: Record<string, unknown>): Record<string, unknown>[] {
  const type = String(input.type ?? 'script')
  if (type === 'folder') {
    return asRecordArray(input.scripts).flatMap(flattenScriptTree)
  }

  return [input]
}

function normalizePromptModule(input: Record<string, unknown>): PromptModule {
  return {
    id: String(input.identifier ?? input.id ?? crypto.randomUUID()),
    name: String(input.name ?? '未命名模块'),
    enabled: input.enabled !== false,
    role: (input.role as PromptModule['role'] | undefined) ?? 'system',
    content: String(input.content ?? ''),
    systemPrompt: Boolean(input.system_prompt ?? false),
    injectionPosition: Number(input.injection_position ?? 0) === 1 ? 1 : 0,
    injectionDepth: Number(input.injection_depth ?? 0) || 0,
    injectionOrder: Number(input.injection_order ?? 100) || 100,
    marker: Boolean(input.marker ?? false),
    forbidOverrides: Boolean(input.forbid_overrides ?? false),
    source: 'preset',
  }
}

function normalizePromptOrderEntry(input: unknown): PromptOrderEntry | null {
  if (typeof input === 'string' && input.trim()) {
    return {
      identifier: input.trim(),
      enabled: true,
    }
  }

  const record = asRecord(input)
  if (!record) {
    return null
  }

  const identifier = String(record.identifier ?? record.id ?? '').trim()
  if (!identifier) {
    return null
  }

  return {
    identifier,
    enabled: record.enabled !== false,
  }
}

function normalizePromptOrder(rawPromptOrder: unknown, prompts: PromptModule[]) {
  const promptMap = new Map(prompts.map((prompt) => [prompt.id, prompt]))
  const directEntries = Array.isArray(rawPromptOrder)
    ? rawPromptOrder.map(normalizePromptOrderEntry).filter((item): item is PromptOrderEntry => Boolean(item))
    : []

  const groupedEntries = Array.isArray(rawPromptOrder)
    ? rawPromptOrder
        .map(asRecord)
        .filter((item): item is Record<string, unknown> => Boolean(item))
        .map((item) => {
          const order = Array.isArray(item.order)
            ? item.order.map(normalizePromptOrderEntry).filter((entry): entry is PromptOrderEntry => Boolean(entry))
            : []

          return {
            characterId: item.character_id == null ? null : Number(item.character_id),
            order,
          }
        })
        .filter((item) => item.order.length > 0)
    : []

  const nextEntries = (() => {
    if (groupedEntries.length > 0) {
      return groupedEntries[0]!.order
    }

    if (directEntries.length > 0) {
      return directEntries
    }

    return prompts.map((prompt) => ({
      identifier: prompt.id,
      enabled: prompt.enabled,
    }))
  })()

  const appended = prompts
    .filter((prompt) => !nextEntries.some((entry) => entry.identifier === prompt.id))
    .map((prompt) => ({
      identifier: prompt.id,
      enabled: prompt.enabled,
    }))

  const promptOrderEntries = [...nextEntries, ...appended]
  const promptOrder = promptOrderEntries
    .map((entry) => entry.identifier)
    .filter((identifier) => promptMap.has(identifier) || identifier.length > 0)

  return {
    promptOrder,
    promptOrderEntries,
  }
}

function parseEmbeddedSpresetSettings(prompts: PromptModule[]) {
  const settingsPrompt = prompts.find((prompt) => prompt.id === 'SPresetSettings' || prompt.name.includes('SPreset'))
  if (!settingsPrompt?.content) {
    return {}
  }

  try {
    const parsed = JSON.parse(settingsPrompt.content)
    return asRecord(parsed) ?? {}
  } catch {
    return {}
  }
}

function normalizePlacement(value: unknown): Array<1 | 2> {
  const numbers = Array.isArray(value) ? value : [value]
  const placements = numbers
    .map((item) => Number(item))
    .filter((item): item is 1 | 2 => item === 1 || item === 2)

  return placements.length > 0 ? placements : [1]
}

function normalizeRegexScript(input: Record<string, unknown>, source: RegexScript['source']): RegexScript {
  return {
    id: String(input.id ?? crypto.randomUUID()),
    scriptName: String(input.scriptName ?? input.name ?? 'regex-script'),
    findRegex: String(input.findRegex ?? input.find_regex ?? ''),
    replaceString: String(input.replaceString ?? input.replace_string ?? ''),
    placement: normalizePlacement(input.placement),
    minDepth: input.minDepth == null ? null : Number(input.minDepth),
    maxDepth: input.maxDepth == null ? null : Number(input.maxDepth),
    markdownOnly: Boolean(input.markdownOnly ?? false),
    promptOnly: Boolean(input.promptOnly ?? false),
    runOnEdit: Boolean(input.runOnEdit ?? false),
    trimStrings: Array.isArray(input.trimStrings) ? input.trimStrings.map((item) => String(item)) : [],
    substituteRegex: Number(input.substituteRegex ?? 0) || 0,
    disabled: Boolean(input.disabled ?? false),
    source,
  }
}

function collectRegexScripts(
  extensions: Record<string, unknown>,
  spresetSettings: Record<string, unknown>,
) {
  const spreset = asRecord(extensions.SPreset) ?? {}
  const regexSources: RegexScript[] = [
    ...asRecordArray(extensions.regex_scripts).map((item) => normalizeRegexScript(item, 'preset')),
    ...asRecordArray(asRecord(spreset.RegexBinding)?.regexes).map((item) => normalizeRegexScript(item, 'spreset')),
    ...asRecordArray(asRecord(spresetSettings.RegexBinding)?.regexes).map((item) => normalizeRegexScript(item, 'spreset')),
  ]

  const seen = new Set<string>()
  return regexSources.filter((script) => {
    const signature = `${script.id}:${script.scriptName}:${script.findRegex}:${script.replaceString}:${script.placement.join(',')}`
    if (seen.has(signature)) {
      return false
    }
    seen.add(signature)
    return Boolean(script.findRegex)
  })
}

function mergeRecords(...values: unknown[]) {
  return values.reduce<Record<string, unknown>>((result, value) => {
    const record = asRecord(value)
    if (!record) {
      return result
    }

    return {
      ...result,
      ...record,
    }
  }, {})
}

function collectStopStrings(...values: unknown[]) {
  const stopStrings = values.flatMap((value) => {
    if (typeof value === 'string' && value.trim()) {
      return [value.trim()]
    }

    if (Array.isArray(value)) {
      return value
        .map((item) => String(item).trim())
        .filter(Boolean)
    }

    return []
  })

  return Array.from(new Set(stopStrings))
}

const DEFAULT_LINGJING_SOURCES: LingjingContextSource[] = [
  {
    key: 'novel_meta',
    label: '作品基础信息',
    description: '把书名、简介和目标字数交给模型，避免写偏作品定位。',
    enabled: true,
  },
  {
    key: 'chapter_brief',
    label: '章节任务',
    description: '把章节标题、剧情指导、当前任务和写作目标带入预设链路。',
    enabled: true,
  },
  {
    key: 'previous_chapters',
    label: '近章内容',
    description: '把最近几章的梗概和当前正文带给模型，帮助衔接前后文。',
    enabled: true,
  },
  {
    key: 'worldbook',
    label: '世界书',
    description: '把世界观、地点、势力和设定资料接入预设。',
    enabled: true,
  },
  {
    key: 'characters',
    label: '角色卡',
    description: '把人物卡资料接入预设，维持角色一致性。',
    enabled: true,
  },
  {
    key: 'events',
    label: '事件库',
    description: '把已确认的重要事件接入预设，避免遗忘关键剧情。',
    enabled: true,
  },
]

function normalizeLingjingSources(value: unknown) {
  if (Array.isArray(value)) {
    const sourceMap = new Map(DEFAULT_LINGJING_SOURCES.map((item) => [item.key, item]))
    return value
      .map(asRecord)
      .filter((item): item is Record<string, unknown> => Boolean(item))
      .map((item) => {
        const key = String(item.key ?? '').trim() as LingjingContextSource['key']
        const fallback = sourceMap.get(key)
        if (!fallback) {
          return null
        }

        return {
          key,
          label: String(item.label ?? fallback.label),
          description: String(item.description ?? fallback.description),
          enabled: item.enabled == null ? fallback.enabled : item.enabled !== false,
        } satisfies LingjingContextSource
      })
      .filter((item): item is LingjingContextSource => Boolean(item))
  }

  const record = asRecord(value)
  if (!record) {
    return DEFAULT_LINGJING_SOURCES
  }

  return DEFAULT_LINGJING_SOURCES.map((item) => ({
    ...item,
    enabled: record[item.key] == null ? item.enabled : record[item.key] !== false,
  }))
}

function parseHelperScripts(extensions: Record<string, unknown>): HelperScriptMeta[] {
  return asRecordArray(asRecord(extensions.tavern_helper)?.scripts)
    .flatMap(flattenScriptTree)
    .map((item) => ({
      id: String(item.id ?? crypto.randomUUID()),
      type: 'script' as const,
      name: String(item.name ?? '未命名助手'),
      enabled: item.enabled !== false,
      description: sanitizeText(String(item.info ?? item.content ?? '')),
      content: String(item.content ?? ''),
      button: {
        enabled: asRecord(item.button)?.enabled !== false,
        buttons: Array.isArray(asRecord(item.button)?.buttons)
          ? (asRecord(item.button)?.buttons as unknown[])
              .map(asRecord)
              .filter((button): button is Record<string, unknown> => Boolean(button))
              .map((button) => ({
                name: String(button.name ?? ''),
                visible: button.visible !== false,
              }))
          : [],
      },
      data: asRecord(item.data) ?? {},
    }))
}

function parseLingjingContext(extensions: Record<string, unknown>) {
  const lingjing = asRecord(extensions.lingjing) ?? {}
  const tavernHelper = asRecord(extensions.tavern_helper) ?? {}

  return {
    sources: normalizeLingjingSources(lingjing.sources),
    helperScripts: parseHelperScripts(extensions),
    helperVariables: asRecord(tavernHelper.variables) ?? {},
  }
}

function normalizeSeed(value: unknown) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null
  }

  return Math.floor(parsed)
}

export function resolveParsedPreset(rawJson: unknown, fallback?: ParsedPreset | null): ParsedPreset {
  const record = asRecord(rawJson)
  if (record) {
    try {
      return parsePreset(record)
    } catch {
      // Fall back to the stored cache only when the source JSON is unusable.
    }
  }

  if (fallback) {
    return fallback
  }

  return parsePreset({})
}

export function parsePreset(rawJson: Record<string, unknown>): ParsedPreset {
  const promptInputs = asRecordArray(rawJson.prompts)
  const prompts = promptInputs.map(normalizePromptModule)
  const promptMap = Object.fromEntries(prompts.map((prompt) => [prompt.id, prompt]))
  const { promptOrder, promptOrderEntries } = normalizePromptOrder(rawJson.prompt_order, prompts)
  const extensions = asRecord(rawJson.extensions) ?? {}
  const embeddedSpresetSettings = parseEmbeddedSpresetSettings(prompts)
  const spreset = asRecord(extensions.SPreset) ?? {}
  const chatSquash = mergeRecords(extensions.ChatSquash, spreset.ChatSquash, embeddedSpresetSettings.ChatSquash)
  const stopStrings = collectStopStrings(
    rawJson.stop_string,
    rawJson.stop_strings,
    chatSquash.enable_stop_string === false ? [] : chatSquash.stop_string,
  )

  return {
    promptOrder,
    promptOrderEntries,
    prompts,
    promptMap,
    regexScripts: collectRegexScripts(extensions, embeddedSpresetSettings),
    chatSquash,
    modelParams: {
      temperature: rawJson.temperature ?? 0.8,
      topP: rawJson.top_p ?? 1,
      topK: rawJson.top_k ?? 0,
      topA: rawJson.top_a ?? 0,
      minP: rawJson.min_p ?? 0,
      repetitionPenalty: rawJson.repetition_penalty ?? 1,
      frequencyPenalty: rawJson.frequency_penalty ?? 0,
      presencePenalty: rawJson.presence_penalty ?? 0,
      maxContext: rawJson.openai_max_context ?? rawJson.max_context ?? 16_000,
      maxTokens: rawJson.openai_max_tokens ?? rawJson.max_tokens ?? 4_000,
      stopStrings,
      showThoughts: rawJson.show_thoughts ?? false,
      reasoningEffort: rawJson.reasoning_effort ?? null,
      verbosity: rawJson.verbosity ?? null,
      enableWebSearch: rawJson.enable_web_search ?? false,
      continuePostfix: rawJson.continue_postfix ?? '',
      continuePrefill: rawJson.continue_prefill ?? false,
      assistantPrefill: rawJson.assistant_prefill ?? '',
      streamOpenAi: rawJson.stream_openai ?? true,
      seed: normalizeSeed(rawJson.seed),
      n: rawJson.n ?? 1,
    },
    lingjingContext: parseLingjingContext(extensions),
  }
}
