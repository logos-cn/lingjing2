import type { SystemConfigValue } from '../types/domain.js'

export const defaultSystemConfigs: Array<{
  key: string
  value: SystemConfigValue
  description: string
}> = [
  {
    key: 'registration_open',
    value: true,
    description: 'Whether public registration is available.',
  },
  {
    key: 'registration_mode',
    value: 'open',
    description: 'Registration mode: open or invite.',
  },
  {
    key: 'invite_code',
    value: '',
    description: 'Invite code required when registration_mode=invite.',
  },
  {
    key: 'default_daily_token_limit',
    value: 100_000,
    description: 'Default daily token limit for new users.',
  },
  {
    key: 'default_rate_limit',
    value: 60,
    description: 'Default request rate limit per minute.',
  },
  {
    key: 'available_models',
    value: [
      { provider: 'deepseek', model: 'deepseek-chat', label: 'DeepSeek Chat' },
      { provider: 'openai', model: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
    ],
    description: 'Models visible to users in settings.',
  },
  {
    key: 'default_model',
    value: 'deepseek-chat',
    description: 'Default model name for platform calls.',
  },
  {
    key: 'maintenance_mode',
    value: false,
    description: 'If true, only admins should access the system.',
  },
  {
    key: 'system_announcement',
    value: '',
    description: 'Banner text shown in the UI.',
  },
]
