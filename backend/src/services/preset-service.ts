import {
  createPreset,
  deletePreset,
  findPresetByIdForUser,
  listPresetsForUser,
  updatePreset,
} from '../models/preset-model.js'
import { findSettings, upsertSettings } from '../models/user-preset-settings-model.js'
import { toPresetDto, toPresetListItemDto, toPresetSettingsDto } from '../models/mappers.js'
import { parsePreset, resolveParsedPreset } from '../engines/preset-parser.js'
import { applyUserSettings } from '../engines/preset-settings-merge.js'
import type { PresetSettingsBlob } from '../types/domain.js'
import { AppError } from '../utils/errors.js'

export const presetService = {
  async import(userId: string, input: {
    name: string
    description?: string
    rawJson: Record<string, unknown>
    isDefault?: boolean
  }) {
    const parsed = parsePreset(input.rawJson)
    const row = await createPreset({
      user_id: userId,
      name: input.name,
      description: input.description ?? '',
      raw_json: input.rawJson,
      parsed_config: parsed,
      model_params: parsed.modelParams,
      is_default: input.isDefault ?? false,
    })
    return toPresetDto(row)
  },

  async list(userId: string) {
    const rows = await listPresetsForUser(userId)
    return rows.map(toPresetListItemDto)
  },

  async get(userId: string, presetId: string) {
    const row = await findPresetByIdForUser(presetId, userId)
    if (!row) {
      throw new AppError('预设不存在', 404, 'PRESET_NOT_FOUND')
    }

    const dto = toPresetDto(row)

    if (row.is_default && row.user_id !== userId) {
      const settings = await findSettings(userId, presetId)
      if (settings && Object.keys(settings.settings).length > 0) {
        dto.parsedConfig = applyUserSettings(dto.parsedConfig, settings.settings)
        dto.modelParams = dto.parsedConfig.modelParams
      }
    }

    return dto
  },

  async update(userId: string, presetId: string, patch: {
    name?: string
    description?: string
    rawJson?: Record<string, unknown>
    isDefault?: boolean
  }) {
    const row = await findPresetByIdForUser(presetId, userId)
    if (!row || row.user_id !== userId) {
      throw new AppError('预设不存在或无权限修改', 404, 'PRESET_NOT_FOUND')
    }

    const parsed = patch.rawJson ? parsePreset(patch.rawJson) : resolveParsedPreset(row.raw_json, row.parsed_config)
    const updated = await updatePreset(presetId, {
      name: patch.name ?? row.name,
      description: patch.description ?? row.description,
      raw_json: patch.rawJson ?? row.raw_json,
      parsed_config: parsed,
      model_params: parsed.modelParams,
      is_default: patch.isDefault ?? row.is_default,
    })

    if (!updated) {
      throw new AppError('更新预设失败', 500, 'PRESET_UPDATE_FAILED')
    }

    return toPresetDto(updated)
  },

  async remove(userId: string, presetId: string) {
    const row = await findPresetByIdForUser(presetId, userId)
    if (!row || row.user_id !== userId) {
      throw new AppError('预设不存在或无权限删除', 404, 'PRESET_NOT_FOUND')
    }
    await deletePreset(presetId)
  },

  async getSettings(userId: string, presetId: string) {
    const row = await findPresetByIdForUser(presetId, userId)
    if (!row) {
      throw new AppError('预设不存在', 404, 'PRESET_NOT_FOUND')
    }

    const settings = await findSettings(userId, presetId)
    if (!settings) {
      return null
    }
    return toPresetSettingsDto(settings)
  },

  async saveSettings(userId: string, presetId: string, settings: PresetSettingsBlob) {
    const row = await findPresetByIdForUser(presetId, userId)
    if (!row) {
      throw new AppError('预设不存在', 404, 'PRESET_NOT_FOUND')
    }

    if (row.user_id === userId) {
      throw new AppError('不能对自己的预设保存覆写设置，请直接编辑预设', 400, 'CANNOT_OVERRIDE_OWN_PRESET')
    }

    const updated = await upsertSettings(userId, presetId, settings)
    return toPresetSettingsDto(updated)
  },

  async duplicate(userId: string, presetId: string) {
    const source = await findPresetByIdForUser(presetId, userId)
    if (!source) {
      throw new AppError('预设不存在', 404, 'PRESET_NOT_FOUND')
    }
    const parsed = resolveParsedPreset(source.raw_json, source.parsed_config)

    const copy = await createPreset({
      user_id: userId,
      name: `${source.name} 副本`,
      description: source.description,
      raw_json: source.raw_json,
      parsed_config: parsed,
      model_params: parsed.modelParams,
      is_default: false,
    })
    return toPresetDto(copy)
  },

  async export(userId: string, presetId: string) {
    const row = await findPresetByIdForUser(presetId, userId)
    if (!row) {
      throw new AppError('预设不存在', 404, 'PRESET_NOT_FOUND')
    }
    return row.raw_json
  },
}
