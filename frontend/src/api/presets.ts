import type { Preset, PresetSettingsOverrides, PresetSummary } from '../types/models'
import { http } from './http'

export async function importPreset(payload: {
  name: string
  description?: string
  rawJson: Record<string, unknown>
  isDefault?: boolean
}) {
  const { data } = await http.post<Preset>('/api/presets/import', payload)
  return data
}

export async function listPresets() {
  const { data } = await http.get<PresetSummary[]>('/api/presets')
  return data
}

export async function getPreset(id: string) {
  const { data } = await http.get<Preset>(`/api/presets/${id}`)
  return data
}

export async function updatePreset(id: string, payload: Partial<Preset> & { rawJson?: Record<string, unknown> }) {
  const { data } = await http.put<Preset>(`/api/presets/${id}`, payload)
  return data
}

export async function deletePreset(id: string) {
  await http.delete(`/api/presets/${id}`)
}

export async function duplicatePreset(id: string) {
  const { data } = await http.post<Preset>(`/api/presets/${id}/duplicate`)
  return data
}

export async function exportPreset(id: string) {
  const { data } = await http.get<Record<string, unknown>>(`/api/presets/${id}/export`)
  return data
}

export async function getPresetSettings(id: string) {
  const { data } = await http.get<{
    id: string
    userId: string
    presetId: string
    settings: PresetSettingsOverrides
    createdAt: string
    updatedAt: string
  }>(`/api/presets/${id}/settings`)
  return data
}

export async function savePresetSettings(id: string, settings: PresetSettingsOverrides) {
  const { data } = await http.put<{
    id: string
    userId: string
    presetId: string
    settings: PresetSettingsOverrides
    createdAt: string
    updatedAt: string
  }>(`/api/presets/${id}/settings`, settings)
  return data
}
