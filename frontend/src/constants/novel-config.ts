import type { CharacterTemplateField } from '../types/models'

export const DEFAULT_CHARACTER_TEMPLATE: CharacterTemplateField[] = [
  { key: 'name', label: '姓名', kind: 'single_line', builtIn: true },
  { key: 'aliases', label: '别名', kind: 'single_line', builtIn: true },
  { key: 'description', label: '人物描述', kind: 'multi_line', builtIn: true },
  { key: 'personality', label: '性格', kind: 'single_line', builtIn: true },
  { key: 'status', label: '状态', kind: 'single_line', builtIn: true },
]

export const WORLD_ENTRY_CATEGORY_PRESETS = [
  '时代背景',
  '势力设定',
  '人物组织',
  '地点设定',
  '职位设定',
  '功法设定',
  '物品设定',
  '规则设定',
]
