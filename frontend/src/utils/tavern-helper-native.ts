import type { HelperDiagnostic, HelperScriptMeta, Preset } from '../types/models'

export interface NativeStopRule {
  scriptId: string
  scriptName: string
  pattern: RegExp | null
}

function asRecord(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function readString(value: unknown, fallback = '') {
  return typeof value === 'string' ? value : fallback
}

function parseBareImportUrl(content?: string) {
  if (!content) {
    return null
  }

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

function buildStopRule(script: HelperScriptMeta) {
  const importUrl = parseBareImportUrl(script.content)
  if (!importUrl || !importUrl.includes('/压缩相邻消息/')) {
    return null
  }

  const data = asRecord(script.data)
  const stopString = readString(data?.stop_string)

  return {
    scriptId: script.id,
    scriptName: script.name,
    pattern: compileStopPattern(stopString),
  } satisfies NativeStopRule
}

export function isNativeCompatibleHelperScript(script: HelperScriptMeta) {
  return buildStopRule(script) !== null
}

export function createNativeCompatibilityDiagnostic(script: HelperScriptMeta): HelperDiagnostic | null {
  if (!isNativeCompatibleHelperScript(script)) {
    return null
  }

  return {
    scriptId: script.id,
    scriptName: script.name,
    error: '检测到模块脚本，已改用灵境内置兼容层执行。',
    level: 'info',
  }
}

export function collectNativeStopRules(preset: Preset) {
  return preset.parsedConfig.lingjingContext.helperScripts
    .filter((script) => script.enabled)
    .map((script) => buildStopRule(script))
    .filter((rule): rule is NativeStopRule => rule !== null)
}

export function applyNativeStopRules(text: string, rules: NativeStopRule[]) {
  let earliestMatchIndex = -1

  for (const rule of rules) {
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
