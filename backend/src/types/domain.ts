export type UserRole = 'user' | 'admin'
export type UserStatus = 'active' | 'banned'
export type NovelStatus = 'drafting' | 'completed' | 'archived'
export type ChapterStatus = 'outline' | 'generating' | 'draft' | 'polished' | 'final'
export type SnapshotTriggerType = 'before_ai_edit' | 'manual_save' | 'auto_save'
export type ExtractionJobStatus = 'queued' | 'processing' | 'completed' | 'failed'
export type ExtractionTriggerType = 'auto_save' | 'manual' | 'generation_accept'
export type ExtractionEntityType = 'character' | 'world_entry' | 'event'
export type ExtractionChangeType = 'create' | 'update' | 'conflict'
export type ExtractionChangeStatus = 'pending' | 'accepted' | 'rejected' | 'modified'
export type ApiKeyStatus = 'active' | 'disabled' | 'error'
export type UsageActionType =
  | 'generate_chapter'
  | 'continue_writing'
  | 'rewrite_selection'
  | 'expand_selection'
  | 'polish_selection'
  | 'chat_assist'
  | 'extraction'
export type ApiKeySource = 'platform' | 'user_own' | 'mock'

export interface CharacterTemplateField {
  key: string
  label: string
  kind: 'single_line' | 'multi_line'
  builtIn: boolean
}

export type SystemConfigValue =
  | string
  | number
  | boolean
  | null
  | SystemConfigValue[]
  | { [key: string]: SystemConfigValue }

export interface AuthTokenPayload {
  sub: string
  username: string
  role: UserRole
}

export interface RefreshTokenPayload extends AuthTokenPayload {
  sid: string
  type: 'refresh'
}

export interface SafeUser {
  id: string
  username: string
  nickname: string | null
  avatarUrl: string | null
  role: UserRole
  status: UserStatus
  ownApiBase: string | null
  ownApiModel: string | null
  dailyTokenLimit: number
  dailyTokenUsed: number
  createdAt: string
  updatedAt: string
}

export interface ModelOptionDto {
  provider: string
  model: string
  label: string
}

export interface UserRow {
  id: string
  username: string
  password_hash: string
  role: UserRole
  nickname: string | null
  avatar_url: string | null
  own_api_key_encrypted: string | null
  own_api_base: string | null
  own_api_model: string | null
  daily_token_limit: number
  daily_token_used: number
  status: UserStatus
  created_at: Date
  updated_at: Date
}

export interface RefreshSessionRow {
  id: string
  user_id: string
  refresh_token_hash: string
  expires_at: Date
  created_at: Date
  updated_at: Date
}

export interface NovelRow {
  id: string
  user_id: string
  title: string
  description: string
  style_guide: string
  preset_id: string | null
  word_count_target: number
  status: NovelStatus
  character_template: CharacterTemplateField[]
  created_at: Date
  updated_at: Date
}

export interface ChapterRow {
  id: string
  novel_id: string
  order_index: number
  title: string
  content: string
  plot_directive: string
  word_count: number
  status: ChapterStatus
  generation_log: Record<string, unknown> | null
  created_at: Date
  updated_at: Date
}

export interface ChapterMessageRow {
  id: string
  chapter_id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  reasoning: string | null
  tokens_used: number
  order_index: number
  created_at: Date
  updated_at: Date
}

export interface SnapshotRow {
  id: string
  chapter_id: string
  content: string
  trigger_type: SnapshotTriggerType
  created_at: Date
}

export interface WorldEntryRow {
  id: string
  novel_id: string
  category: string
  name: string
  keywords: string[]
  content: string
  source_chapter: string | null
  auto_extracted: boolean
  confidence: number
  is_confirmed: boolean
  created_at: Date
  updated_at: Date
}

export interface CharacterRow {
  id: string
  novel_id: string
  name: string
  aliases: string[]
  description: string
  personality: string
  relationships: Array<{ target: string; relation: string; detail?: string }>
  arc_summary: string
  first_appear: string | null
  last_appear: string | null
  status: 'active' | 'deceased' | 'departed' | 'unknown'
  extra_profile: Record<string, string>
  field_locks: Record<string, boolean>
  auto_extracted: boolean
  is_confirmed: boolean
  created_at: Date
  updated_at: Date
}

export interface NovelEventRow {
  id: string
  novel_id: string
  title: string
  keywords: string[]
  summary: string
  source_chapter: string | null
  auto_extracted: boolean
  confidence: number
  is_confirmed: boolean
  created_at: Date
  updated_at: Date
}

export interface PromptModule {
  id: string
  name: string
  enabled: boolean
  role: 'system' | 'user' | 'assistant'
  content: string
  systemPrompt: boolean
  injectionPosition: 0 | 1
  injectionDepth: number
  injectionOrder: number
  marker: boolean
  forbidOverrides: boolean
  source: 'preset' | 'lingjing'
}

export interface PromptOrderEntry {
  identifier: string
  enabled: boolean
}

export interface HelperScriptButton {
  name: string
  visible: boolean
}

export interface HelperScriptMeta {
  id: string
  name: string
  type: 'script'
  enabled: boolean
  description: string
  content: string
  button: {
    enabled: boolean
    buttons: HelperScriptButton[]
  }
  data: Record<string, unknown>
}

export interface LingjingContextSource {
  key: 'novel_meta' | 'chapter_brief' | 'previous_chapters' | 'worldbook' | 'characters' | 'events'
  label: string
  description: string
  enabled: boolean
}

export interface LingjingPresetConfig {
  sources: LingjingContextSource[]
  helperScripts: HelperScriptMeta[]
  helperVariables: Record<string, unknown>
}

export interface RegexScript {
  id: string
  scriptName: string
  findRegex: string
  replaceString: string
  placement: Array<1 | 2>
  minDepth?: number | null
  maxDepth?: number | null
  markdownOnly?: boolean
  promptOnly?: boolean
  runOnEdit?: boolean
  trimStrings?: string[]
  substituteRegex?: number
  disabled?: boolean
  source: 'preset' | 'spreset'
}

export interface ParsedPreset {
  promptOrder: string[]
  promptOrderEntries: PromptOrderEntry[]
  prompts: PromptModule[]
  promptMap: Record<string, PromptModule>
  regexScripts: RegexScript[]
  chatSquash: Record<string, unknown>
  modelParams: Record<string, unknown>
  lingjingContext: LingjingPresetConfig
}

export interface PresetRow {
  id: string
  user_id: string
  name: string
  description: string
  raw_json: Record<string, unknown>
  parsed_config: ParsedPreset
  model_params: Record<string, unknown>
  is_default: boolean
  created_at: Date
  updated_at: Date
}

export interface ExtractionJobRow {
  id: string
  novel_id: string
  chapter_id: string
  status: ExtractionJobStatus
  trigger_type: ExtractionTriggerType
  result: Record<string, unknown> | null
  error_message: string | null
  tokens_used: number
  created_at: Date
  updated_at: Date
}

export interface ExtractionChangeRow {
  id: string
  job_id: string
  entity_type: ExtractionEntityType
  change_type: ExtractionChangeType
  entity_id: string | null
  proposed_data: Record<string, unknown>
  status: ExtractionChangeStatus
  created_at: Date
  updated_at: Date
}

export interface PlatformApiKeyRow {
  id: string
  name: string
  api_key_encrypted: string
  api_base: string
  model_name: string
  weight: number
  status: ApiKeyStatus
  daily_calls: number
  daily_tokens: number
  total_tokens: number
  last_error: string | null
  created_at: Date
  updated_at: Date
}

export interface UsageLogRow {
  id: string
  user_id: string
  novel_id: string | null
  chapter_id: string | null
  action_type: UsageActionType
  model: string
  input_tokens: number
  output_tokens: number
  total_tokens: number
  api_key_source: ApiKeySource
  platform_key_id: string | null
  duration_ms: number
  created_at: Date
}

export interface AuditLogRow {
  id: string
  operator_id: string | null
  action: string
  detail: Record<string, unknown>
  target_type: string
  target_id: string | null
  ip_address: string | null
  created_at: Date
}

export interface SystemConfigRow {
  id: string
  key: string
  value: SystemConfigValue
  description: string
  created_at: Date
  updated_at: Date
}

export interface PromptContext {
  novel: NovelDto
  chapter: ChapterDto
  previousChapters: ChapterDto[]
  worldEntries: WorldEntryDto[]
  characters: CharacterDto[]
  events: NovelEventDto[]
  preset?: PresetDto | null
  currentContent?: string
  selection?: string
  wordTarget?: number
  authorName?: string
  assistantName?: string
  action?: AiGenerationRequest['action']
  userMessage?: string
}

export interface PromptMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface HelperDiagnostic {
  scriptId: string
  scriptName: string
  error: string
  level?: 'info' | 'warning' | 'error'
}

export interface AiTokenPayload {
  mode?: 'append' | 'replace'
  text: string
  reasoning?: string
}

export interface AiGenerationRequest {
  action:
    | 'generate_chapter'
    | 'continue_writing'
    | 'rewrite_selection'
    | 'expand_selection'
    | 'polish_selection'
    | 'chat_assist'
  novelId: string
  chapterId: string
  selection?: string
  userMessage?: string
  wordTarget?: number
  previewOnly?: boolean
  currentContentHtml?: string
  contextMode?: 'current' | 'full' | 'range'
  chapterRange?: { from: number; to: number }
}

export interface AiUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
  durationMs: number
  model: string
  apiKeySource: ApiKeySource
  platformKeyId: string | null
  cacheHitTokens?: number
  cacheMissTokens?: number
}

export interface AiStreamDonePayload {
  chapterId: string
  snapshotId: string | null
  usage: AiUsage
  helperDiagnostics: HelperDiagnostic[]
}

export interface NovelDto {
  id: string
  userId: string
  title: string
  description: string
  styleGuide: string
  presetId: string | null
  wordCountTarget: number
  status: NovelStatus
  characterTemplate: CharacterTemplateField[]
  createdAt: string
  updatedAt: string
}

export interface ChapterDto {
  id: string
  novelId: string
  orderIndex: number
  title: string
  content: string
  plotDirective: string
  wordCount: number
  status: ChapterStatus
  generationLog: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}

export interface SnapshotDto {
  id: string
  chapterId: string
  content: string
  triggerType: SnapshotTriggerType
  createdAt: string
}

export interface WorldEntryDto {
  id: string
  novelId: string
  category: string
  name: string
  keywords: string[]
  content: string
  sourceChapter: string | null
  autoExtracted: boolean
  confidence: number
  isConfirmed: boolean
  createdAt: string
  updatedAt: string
}

export interface CharacterDto {
  id: string
  novelId: string
  name: string
  aliases: string[]
  description: string
  personality: string
  relationships: Array<{ target: string; relation: string; detail?: string }>
  arcSummary: string
  firstAppear: string | null
  lastAppear: string | null
  status: 'active' | 'deceased' | 'departed' | 'unknown'
  extraProfile: Record<string, string>
  fieldLocks: Record<string, boolean>
  autoExtracted: boolean
  isConfirmed: boolean
  createdAt: string
  updatedAt: string
}

export interface NovelEventDto {
  id: string
  novelId: string
  title: string
  keywords: string[]
  summary: string
  sourceChapter: string | null
  autoExtracted: boolean
  confidence: number
  isConfirmed: boolean
  createdAt: string
  updatedAt: string
}

export interface PresetDto {
  id: string
  userId: string
  name: string
  description: string
  rawJson: Record<string, unknown>
  parsedConfig: ParsedPreset
  modelParams: Record<string, unknown>
  isDefault: boolean
  createdAt: string
  updatedAt: string
}

export interface PresetListItemDto {
  id: string
  userId: string
  name: string
  description: string
  promptCount: number
  isDefault: boolean
  hasCustomSettings: boolean
  createdAt: string
  updatedAt: string
}

export interface PresetSettingsBlob {
  promptOverrides?: Record<string, { enabled: boolean }>
  modelParams?: Record<string, unknown>
  lingjingSources?: Record<string, { enabled: boolean }>
}

export interface UserPresetSettingsRow {
  id: string
  user_id: string
  preset_id: string
  settings: PresetSettingsBlob
  created_at: Date
  updated_at: Date
}

export interface PresetSettingsDto {
  id: string
  userId: string
  presetId: string
  settings: PresetSettingsBlob
  createdAt: string
  updatedAt: string
}

export interface ExtractionJobDto {
  id: string
  novelId: string
  chapterId: string
  status: ExtractionJobStatus
  triggerType: ExtractionTriggerType
  result: Record<string, unknown> | null
  errorMessage: string | null
  tokensUsed: number
  createdAt: string
  updatedAt: string
}

export interface BackgroundAiProgressEntryDto {
  id: string
  kind: 'status' | 'stream'
  title: string
  content: string
  createdAt: string
}

export interface BackgroundAiJobDto {
  id: string
  kind: 'extraction'
  novelId: string
  novelTitle: string
  chapterId: string
  chapterTitle: string
  status: ExtractionJobStatus
  triggerType: ExtractionTriggerType
  errorMessage: string | null
  stageLabel: string
  detailText: string
  previewText: string
  progressEntries: BackgroundAiProgressEntryDto[]
  createdAt: string
  updatedAt: string
}

export interface ExtractionChangeDto {
  id: string
  jobId: string
  entityType: ExtractionEntityType
  changeType: ExtractionChangeType
  entityId: string | null
  proposedData: Record<string, unknown>
  status: ExtractionChangeStatus
  createdAt: string
  updatedAt: string
}

export interface ManualExtractionResultItemDto {
  changeId: string
  entityType: ExtractionEntityType
  changeType: ExtractionChangeType
  title: string
  summary: string
  chapterTitle: string
}

export interface ManualExtractionResultDto {
  entityType: ExtractionEntityType
  processedChapters: number
  skippedChapters: number
  reusedChapters: number
  failedChapters: string[]
  totalChanges: number
  pendingChanges: number
  acceptedChanges: number
  items: ManualExtractionResultItemDto[]
}

export interface WorldbookAssistantResultItemDto {
  action: 'create' | 'update' | 'delete'
  name: string
  category: string
  summary: string
}

export interface StyleGuideExtractionResultDto {
  novel: NovelDto
  styleGuide: string
  chaptersUsed: number
  sourceWordCount: number
}

export interface WorldbookAssistantResultDto {
  reply: string
  items: WorldbookAssistantResultItemDto[]
}

export interface PlatformApiKeyDto {
  id: string
  name: string
  apiBase: string
  modelName: string
  weight: number
  status: ApiKeyStatus
  dailyCalls: number
  dailyTokens: number
  totalTokens: number
  lastError: string | null
  createdAt: string
  updatedAt: string
}

export interface UsageLogDto {
  id: string
  userId: string
  novelId: string | null
  chapterId: string | null
  actionType: UsageActionType
  model: string
  inputTokens: number
  outputTokens: number
  totalTokens: number
  apiKeySource: ApiKeySource
  platformKeyId: string | null
  durationMs: number
  createdAt: string
}

export interface AuditLogDto {
  id: string
  operatorId: string | null
  action: string
  detail: Record<string, unknown>
  targetType: string
  targetId: string | null
  ipAddress: string | null
  createdAt: string
}

export interface SystemConfigDto {
  id: string
  key: string
  value: SystemConfigValue
  description: string
  createdAt: string
  updatedAt: string
}
