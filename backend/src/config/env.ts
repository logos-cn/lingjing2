import { config as loadEnv } from 'dotenv'
import { z } from 'zod'

loadEnv()

function normalizeBaseUrl(url: string) {
  return url.endsWith('/') ? url.slice(0, -1) : url
}

function parseBoolean(value: string | undefined, fallback: boolean) {
  if (value == null) {
    return fallback
  }

  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase())
}

function parseInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.floor(parsed) : fallback
}

const envSchema = z.object({
  NODE_ENV: z.string().optional(),
  PORT: z.string().optional(),
  HOST: z.string().optional(),
  FRONTEND_ORIGIN: z.string().optional(),
  DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  JWT_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  JWT_ACCESS_TTL: z.string().optional(),
  JWT_REFRESH_TTL: z.string().optional(),
  ACCESS_TOKEN_COOKIE: z.string().optional(),
  REFRESH_TOKEN_COOKIE: z.string().optional(),
  DEFAULT_ADMIN_USERNAME: z.string().optional(),
  DEFAULT_ADMIN_PASSWORD: z.string().optional(),
  API_KEY_ENCRYPTION_SECRET: z.string().optional(),
  COOKIE_SECURE: z.string().optional(),
  AUTO_MIGRATE: z.string().optional(),
  ENABLE_WORKERS: z.string().optional(),
  REGISTRATION_OPEN: z.string().optional(),
  DEFAULT_DAILY_TOKEN_LIMIT: z.string().optional(),
  DEFAULT_RATE_LIMIT: z.string().optional(),
  DEFAULT_MODEL: z.string().optional(),
  AVAILABLE_MODELS: z.string().optional(),
  LLM_BASE_URL: z.string().optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  LLM_DEFAULT_TARGET_WORDS: z.string().optional(),
  ALLOW_MOCK_AI: z.string().optional(),
})

const env = envSchema.parse(process.env)

const defaultAvailableModels = [
  { provider: 'deepseek', model: 'deepseek-chat', label: 'DeepSeek Chat' },
  { provider: 'openai', model: 'gpt-4.1-mini', label: 'GPT-4.1 Mini' },
]

function parseAvailableModels(input: string | undefined) {
  if (!input) {
    return defaultAvailableModels
  }

  try {
    const parsed = JSON.parse(input)
    if (Array.isArray(parsed)) {
      return parsed
    }
  } catch {
    return input
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((model) => ({ provider: 'openai-compatible', model, label: model }))
  }

  return defaultAvailableModels
}

export const appConfig = {
  nodeEnv: env.NODE_ENV ?? 'development',
  isProduction: (env.NODE_ENV ?? 'development') === 'production',
  host: env.HOST ?? '0.0.0.0',
  port: parseInteger(env.PORT, 3000),
  frontendOrigin: env.FRONTEND_ORIGIN ?? 'http://localhost:5173',
  databaseUrl: env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5432/lingjing2',
  redisUrl: env.REDIS_URL ?? 'redis://127.0.0.1:6379',
  jwtSecret: env.JWT_SECRET ?? `lingjing-jwt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  jwtRefreshSecret: env.JWT_REFRESH_SECRET ?? `lingjing-refresh-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  jwtAccessTtl: env.JWT_ACCESS_TTL ?? '15m',
  jwtRefreshTtl: env.JWT_REFRESH_TTL ?? '7d',
  accessTokenCookie: env.ACCESS_TOKEN_COOKIE ?? 'lingjing_access_token',
  refreshTokenCookie: env.REFRESH_TOKEN_COOKIE ?? 'lingjing_refresh_token',
  defaultAdminUsername: env.DEFAULT_ADMIN_USERNAME ?? 'admin',
  defaultAdminPassword: env.DEFAULT_ADMIN_PASSWORD ?? (() => {
    // P0 security: no hardcoded default password. Generate a random one for dev.
    // In production, the startup check (below) blocks this path entirely.
    const pwd = `Admin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    console.log(`[security] 默认管理员密码未设置，已生成临时密码: ${pwd}`)
    return pwd
  })(),
  apiKeyEncryptionSecret: env.API_KEY_ENCRYPTION_SECRET ?? `lingjing-aes-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  cookieSecure: parseBoolean(
    env.COOKIE_SECURE,
    (env.FRONTEND_ORIGIN ?? 'http://localhost:5173').trim().toLowerCase().startsWith('https://'),
  ),
  autoMigrate: parseBoolean(env.AUTO_MIGRATE, true),
  enableWorkers: parseBoolean(env.ENABLE_WORKERS, true),
  registrationOpen: parseBoolean(env.REGISTRATION_OPEN, true),
  defaultDailyTokenLimit: parseInteger(env.DEFAULT_DAILY_TOKEN_LIMIT, 100_000),
  defaultRateLimit: parseInteger(env.DEFAULT_RATE_LIMIT, 60),
  defaultModel: env.DEFAULT_MODEL ?? 'deepseek-chat',
  availableModels: parseAvailableModels(env.AVAILABLE_MODELS),
  llmBaseUrl: normalizeBaseUrl(env.LLM_BASE_URL ?? 'https://api.deepseek.com/v1'),
  llmApiKey: env.LLM_API_KEY ?? '',
  llmModel: env.LLM_MODEL ?? env.DEFAULT_MODEL ?? 'deepseek-chat',
  defaultTargetWords: parseInteger(env.LLM_DEFAULT_TARGET_WORDS, 5_000),
  allowMockAi: parseBoolean(env.ALLOW_MOCK_AI, (env.NODE_ENV ?? 'development') === 'test'),
}

const isProduction = (env.NODE_ENV ?? 'development') === 'production'

if (!isProduction) {
  if (!env.JWT_SECRET) {
    console.warn('[security] JWT_SECRET 未设置，使用随机临时密钥。所有 token 在重启后失效。')
  }
  if (!env.DEFAULT_ADMIN_PASSWORD) {
    console.warn('[security] DEFAULT_ADMIN_PASSWORD 未设置，使用随机临时密码。请记下控制台输出。')
  }
}

if (isProduction) {
  const missing: string[] = []
  if (!env.JWT_SECRET) {
    missing.push('JWT_SECRET')
  }
  if (!env.JWT_REFRESH_SECRET) {
    missing.push('JWT_REFRESH_SECRET')
  }
  if (!env.API_KEY_ENCRYPTION_SECRET) {
    missing.push('API_KEY_ENCRYPTION_SECRET')
  }
  if (!env.DEFAULT_ADMIN_PASSWORD) {
    missing.push('DEFAULT_ADMIN_PASSWORD')
  }
  if (missing.length > 0) {
    throw new Error(
      `生产环境必须设置以下环境变量，不得使用开发默认值：${missing.join(', ')}`,
    )
  }
}
