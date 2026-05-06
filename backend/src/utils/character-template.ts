import type { CharacterTemplateField } from '../types/domain.js'

const BUILT_IN_FIELDS: CharacterTemplateField[] = [
  {
    key: 'name',
    label: '姓名',
    kind: 'single_line',
    builtIn: true,
  },
  {
    key: 'aliases',
    label: '别名',
    kind: 'single_line',
    builtIn: true,
  },
  {
    key: 'description',
    label: '人物描述',
    kind: 'multi_line',
    builtIn: true,
  },
  {
    key: 'personality',
    label: '性格',
    kind: 'single_line',
    builtIn: true,
  },
  {
    key: 'status',
    label: '状态',
    kind: 'single_line',
    builtIn: true,
  },
]

const BUILT_IN_FIELD_KEYS = new Set(BUILT_IN_FIELDS.map((field) => field.key))
const EXTRA_LOCKABLE_FIELD_KEYS = ['relationships', 'arcSummary', 'firstAppear', 'lastAppear'] as const

export function getCharacterLockableFieldKeys(template: CharacterTemplateField[]) {
  return [...new Set([...BUILT_IN_FIELDS.map((field) => field.key), ...EXTRA_LOCKABLE_FIELD_KEYS, ...template.map((field) => field.key)])]
}

function cleanText(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeFieldKind(value: unknown): CharacterTemplateField['kind'] {
  return value === 'multi_line' ? 'multi_line' : 'single_line'
}

function normalizeFieldKey(value: unknown, fallbackIndex: number) {
  const raw = cleanText(value)
  const normalized = raw
    .toLocaleLowerCase('zh-CN')
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '_')
    .replace(/^_+|_+$/g, '')

  return normalized || `field_${fallbackIndex}`
}

export function getDefaultCharacterTemplate() {
  return BUILT_IN_FIELDS.map((field) => ({ ...field }))
}

export function sanitizeCharacterTemplate(input: unknown) {
  const extras = Array.isArray(input) ? input : []
  const seenKeys = new Set<string>()
  const result = getDefaultCharacterTemplate()

  for (const field of result) {
    seenKeys.add(field.key)
  }

  let fallbackIndex = 1

  for (const item of extras) {
    if (!item || typeof item !== 'object') {
      continue
    }

    const record = item as Record<string, unknown>
    const label = cleanText(record.label)
    if (!label) {
      continue
    }

    const requestedKey = cleanText(record.key)
    if (requestedKey && BUILT_IN_FIELD_KEYS.has(requestedKey)) {
      continue
    }

    let key = normalizeFieldKey(record.key ?? record.label, fallbackIndex)
    fallbackIndex += 1

    while (seenKeys.has(key) || BUILT_IN_FIELD_KEYS.has(key)) {
      key = `${key}_${fallbackIndex}`
      fallbackIndex += 1
    }

    seenKeys.add(key)
    result.push({
      key,
      label,
      kind: normalizeFieldKind(record.kind),
      builtIn: false,
    })
  }

  return result
}

export function sanitizeCharacterExtraProfile(
  input: unknown,
  template: CharacterTemplateField[],
) {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const result: Record<string, string> = {}

  for (const field of template) {
    if (field.builtIn) {
      continue
    }

    const value = source[field.key]
    result[field.key] = typeof value === 'string' ? value.trim() : ''
  }

  return result
}

export function sanitizeCharacterFieldLocks(
  input: unknown,
  template: CharacterTemplateField[],
) {
  const source = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const result: Record<string, boolean> = {}

  for (const key of getCharacterLockableFieldKeys(template)) {
    if (source[key] === true) {
      result[key] = true
    }
  }

  return result
}

export function isBuiltInCharacterField(key: string) {
  return BUILT_IN_FIELD_KEYS.has(key)
}
