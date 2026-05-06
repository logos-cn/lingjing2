import { getDb } from '../database/knex.js'
import type { PresetRow } from '../types/domain.js'

export interface PresetRowWithCustomFlag extends PresetRow {
  has_custom_settings: boolean
}

export async function listPresetsForUser(userId: string) {
  return getDb()('presets as p')
    .select(
      'p.*',
      getDb().raw('CASE WHEN ups.id IS NOT NULL THEN true ELSE false END as has_custom_settings'),
    )
    .leftJoin('user_preset_settings as ups', function () {
      this.on('ups.preset_id', '=', 'p.id').andOn('ups.user_id', '=', getDb().raw('?', [userId]))
    })
    .where(function () {
      this.where('p.user_id', userId).orWhere('p.is_default', true)
    })
    .orderBy([
      { column: 'p.is_default', order: 'desc' },
      { column: 'p.updated_at', order: 'desc' },
    ]) as Promise<PresetRowWithCustomFlag[]>
}

export async function findPresetById(id: string) {
  return (await getDb()<PresetRow>('presets').where({ id }).first()) ?? null
}

export async function findPresetByIdForUser(id: string, userId: string) {
  const row = await getDb()<PresetRow>('presets').where({ id }).first()
  if (!row) {
    return null
  }
  if (row.user_id !== userId && !row.is_default) {
    return null
  }
  return row
}

export async function createPreset(input: Omit<PresetRow, 'id' | 'created_at' | 'updated_at'>) {
  const [row] = await getDb()<PresetRow>('presets').insert(input).returning('*')
  return row
}

export async function updatePreset(id: string, patch: Record<string, unknown>) {
  const [row] = await getDb()<PresetRow>('presets')
    .where({ id })
    .update({
      ...patch,
      updated_at: getDb().fn.now(),
    })
    .returning('*')

  return row ?? null
}

export async function deletePreset(id: string) {
  await getDb()('presets').where({ id }).delete()
}
