import { defineStore } from 'pinia'

import * as presetApi from '../api/presets'
import type { Preset, PresetSettingsOverrides, PresetSummary } from '../types/models'

export const usePresetStore = defineStore('preset', {
  state: () => ({
    presets: [] as PresetSummary[],
    currentPreset: null as Preset | null,
    currentSettings: null as PresetSettingsOverrides | null,
  }),
  actions: {
    async fetchAll() {
      this.presets = await presetApi.listPresets()
      return this.presets
    },
    async importPreset(payload: { name: string; description?: string; rawJson: Record<string, unknown>; isDefault?: boolean }) {
      const preset = await presetApi.importPreset(payload)
      await this.fetchAll()
      return preset
    },
    async fetchOne(id: string) {
      this.currentPreset = await presetApi.getPreset(id)
      return this.currentPreset
    },
    async update(id: string, payload: Partial<Preset> & { rawJson?: Record<string, unknown> }) {
      const preset = await presetApi.updatePreset(id, payload)
      this.currentPreset = preset
      await this.fetchAll()
      return preset
    },
    async remove(id: string) {
      await presetApi.deletePreset(id)
      await this.fetchAll()
    },
    async duplicate(id: string) {
      const preset = await presetApi.duplicatePreset(id)
      await this.fetchAll()
      return preset
    },
    async export(id: string) {
      return presetApi.exportPreset(id)
    },
    async fetchSettings(id: string) {
      const result = await presetApi.getPresetSettings(id)
      this.currentSettings = result?.settings ?? null
      return this.currentSettings
    },
    async saveSettings(id: string, settings: PresetSettingsOverrides) {
      const result = await presetApi.savePresetSettings(id, settings)
      this.currentSettings = result.settings
      return result
    },
  },
})
