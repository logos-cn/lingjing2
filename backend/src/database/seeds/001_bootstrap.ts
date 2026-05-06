import type { Knex } from 'knex'

import { appConfig } from '../../config/env.js'
import { defaultSystemConfigs } from '../../config/system-defaults.js'
import { parsePreset } from '../../engines/preset-parser.js'
import { hashPassword } from '../../utils/password.js'

const defaultPreset = {
  name: '灵境默认预设',
  description: '用于章节生成与续写的默认写作预设。',
  raw_json: {
    prompt_order: ['system-style', 'chapter-task'],
    prompts: [
      {
        identifier: 'system-style',
        name: '系统写作约束',
        enabled: true,
        role: 'system',
        system_prompt: true,
        injection_position: 0,
        injection_depth: 0,
        content:
          '你是一名严谨的中文长篇小说协作写作助手。保持剧情连续，风格统一，避免脱离设定。',
      },
      {
        identifier: 'chapter-task',
        name: '章节任务',
        enabled: true,
        role: 'user',
        system_prompt: false,
        injection_position: 0,
        injection_depth: 0,
        content:
          '小说标题：{{novel_title}}\n章节标题：{{chapter_title}}\n剧情指导：{{plot_directive}}\n角色资料：{{character_context}}\n世界资料：{{world_context}}\n事件资料：{{event_context}}\n请输出适合正文编辑器继续修改的章节内容。',
      },
    ],
    extensions: {
      regex_scripts: [],
      ChatSquash: {
        threshold: 0.8,
      },
    },
    temperature: 0.8,
    max_context: 16000,
    openai_max_tokens: 4000,
  },
}

export async function seed(knex: Knex): Promise<void> {
  const existingAdmin = await knex('users').where({ username: appConfig.defaultAdminUsername }).first()
  let adminId = existingAdmin?.id as string | undefined

  if (!existingAdmin) {
    const passwordHash = await hashPassword(appConfig.defaultAdminPassword)
    const [admin] = await knex('users')
      .insert({
        username: appConfig.defaultAdminUsername,
        password_hash: passwordHash,
        role: 'admin',
        daily_token_limit: appConfig.defaultDailyTokenLimit,
        status: 'active',
      })
      .returning(['id'])

    adminId = admin.id
  }

  for (const entry of defaultSystemConfigs) {
    const existing = await knex('system_config').where({ key: entry.key }).first()
    if (!existing) {
      await knex('system_config').insert({
        ...entry,
        value: JSON.stringify(entry.value),
      })
    }
  }

  if (adminId) {
    const existingPreset = await knex('presets')
      .where({ user_id: adminId, name: defaultPreset.name })
      .first()

    if (!existingPreset) {
      const parsedPreset = parsePreset(defaultPreset.raw_json)
      await knex('presets').insert({
        user_id: adminId,
        name: defaultPreset.name,
        description: defaultPreset.description,
        raw_json: defaultPreset.raw_json,
        parsed_config: parsedPreset,
        model_params: parsedPreset.modelParams,
        is_default: true,
      })
    }
  }
}
