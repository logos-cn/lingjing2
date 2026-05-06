import type { ParsedPreset, PresetSettingsBlob } from '../types/domain.js'

export function applyUserSettings(
  parsedConfig: ParsedPreset,
  settings: PresetSettingsBlob,
): ParsedPreset {
  const result: ParsedPreset = JSON.parse(JSON.stringify(parsedConfig))

  if (settings.promptOverrides) {
    for (const [identifier, override] of Object.entries(settings.promptOverrides)) {
      const promptIndex = result.prompts.findIndex((p) => p.id === identifier)
      if (promptIndex >= 0) {
        result.prompts[promptIndex] = {
          ...result.prompts[promptIndex],
          enabled: override.enabled,
        }
      }
      if (result.promptMap[identifier]) {
        result.promptMap[identifier] = {
          ...result.promptMap[identifier],
          enabled: override.enabled,
        }
      }
      const orderIndex = result.promptOrderEntries.findIndex(
        (e) => e.identifier === identifier,
      )
      if (orderIndex >= 0) {
        result.promptOrderEntries[orderIndex] = {
          ...result.promptOrderEntries[orderIndex],
          enabled: override.enabled,
        }
      }
    }
  }

  if (settings.modelParams) {
    result.modelParams = {
      ...result.modelParams,
      ...settings.modelParams,
    }
  }

  if (settings.lingjingSources) {
    for (const [key, override] of Object.entries(settings.lingjingSources)) {
      const sourceIndex = result.lingjingContext.sources.findIndex(
        (s) => s.key === key,
      )
      if (sourceIndex >= 0) {
        result.lingjingContext.sources[sourceIndex] = {
          ...result.lingjingContext.sources[sourceIndex],
          enabled: override.enabled,
        }
      }
    }
  }

  return result
}
