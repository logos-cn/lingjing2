import { getDb } from '../database/knex.js'
import type { UserPresetSettingsRow, PresetSettingsBlob } from '../types/domain.js'

export async function findSettings(userId: string, presetId: string) {
  return (await getDb()<UserPresetSettingsRow>('user_preset_settings')
    .where({ user_id: userId, preset_id: presetId })
    .first()) ?? null
}

export async function upsertSettings(userId: string, presetId: string, settings: PresetSettingsBlob) {
  const [row] = await getDb()<UserPresetSettingsRow>('user_preset_settings')
    .insert({ user_id: userId, preset_id: presetId, settings })
    .onConflict(['user_id', 'preset_id'])
    .merge({ settings, updated_at: getDb().fn.now() })
    .returning('*')
  return row
}

export async function deleteSettings(userId: string, presetId: string) {
  await getDb()('user_preset_settings')
    .where({ user_id: userId, preset_id: presetId })
    .delete()
}
