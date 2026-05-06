export type UserRole = 'user' | 'admin'

export interface CharacterTemplateField {
  key: string
  label: string
  kind: 'single_line' | 'multi_line'
  builtIn: boolean
}

export interface SafeUser {
  id: string
  username: string
  nickname: string | null
  avatarUrl: string | null
  role: UserRole
  status: 'active' | 'banned'
  ownApiBase: string | null
  ownApiModel: string | null
  dailyTokenLimit: number
  dailyTokenUsed: number
  createdAt: string
  updatedAt: string
}

export interface ModelOption {
  provider: string
  model: string
  label: string
}

export interface Novel {
  id: string
  userId: string
  title: string
  description: string
  styleGuide: string
  presetId: string | null
  wordCountTarget: number
  status: 'drafting' | 'completed' | 'archived'
  characterTemplate: CharacterTemplateField[]
  createdAt: string
  updatedAt: string
}

export interface Chapter {
  id: string
  novelId: string
  orderIndex: number
  title: string
  content: string
  plotDirective: string
  wordCount: number
  status: 'outline' | 'generating' | 'draft' | 'polished' | 'final'
  generationLog: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}

export interface Snapshot {
  id: string
  chapterId: string
  content: string
  triggerType: 'before_ai_edit' | 'manual_save' | 'auto_save'
  createdAt: string
}

export interface WorldEntry {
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

export interface Character {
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

export interface NovelEvent {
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

export interface ProjectImportData {
  chapters: Array<{
    title: string
    content?: string
    plotDirective?: string
    status?: Chapter['status']
  }>
  characters: Array<{
    name: string
    aliases?: string[]
    description?: string
    personality?: string
    relationships?: Character['relationships']
    arcSummary?: string
    firstAppear?: string | null
    lastAppear?: string | null
    status?: Character['status']
  }>
  worldEntries: Array<{
    category?: string
    name: string
    keywords?: string[]
    content?: string
  }>
  events: Array<{
    name: string
    keywords?: string[]
    content?: string
  }>
}

export interface ProjectImportRequest extends ProjectImportData {
  clearExisting?: boolean
}

export interface ProjectImportResult {
  clearedExisting: boolean
  imported: {
    chapters: number
    characters: number
    worldEntries: number
    events: number
  }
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

export interface HelperScriptMeta {
  id: string
  name: string
  type?: 'script'
  enabled: boolean
  description: string
  content?: string
  button?: {
    enabled: boolean
    buttons: Array<{
      name: string
      visible: boolean
    }>
  }
  data?: Record<string, unknown>
}

export interface HelperDiagnostic {
  scriptId: string
  scriptName: string
  error: string
  level?: 'info' | 'warning' | 'error'
}

export interface AiUsage {
  inputTokens: number
  outputTokens: number
  totalTokens: number
  durationMs: number
  model: string
  apiKeySource: 'platform' | 'user_own' | 'mock'
  platformKeyId: string | null
  cacheHitTokens?: number
  cacheMissTokens?: number
}

export interface AiStreamDonePayload {
  chapterId: string
  snapshotId?: string | null
  usage: AiUsage
  helperDiagnostics?: HelperDiagnostic[]
}

export interface LingjingContextSource {
  key: 'novel_meta' | 'chapter_brief' | 'previous_chapters' | 'worldbook' | 'characters' | 'events'
  label: string
  description: string
  enabled: boolean
}

export interface ParsedPreset {
  promptOrder: string[]
  promptOrderEntries: PromptOrderEntry[]
  prompts: PromptModule[]
  promptMap: Record<string, PromptModule>
  regexScripts: Array<{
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
  }>
  chatSquash: Record<string, unknown>
  modelParams: Record<string, unknown>
  lingjingContext: {
    sources: LingjingContextSource[]
    helperScripts: HelperScriptMeta[]
    helperVariables?: Record<string, unknown>
  }
}

export interface Preset {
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

export interface PresetSummary {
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

export interface PresetSettingsOverrides {
  promptOverrides?: Record<string, { enabled: boolean }>
  modelParams?: Record<string, unknown>
  lingjingSources?: Record<string, { enabled: boolean }>
}

export interface ExtractionJob {
  id: string
  novelId: string
  chapterId: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  triggerType: 'auto_save' | 'manual' | 'generation_accept'
  result: Record<string, unknown> | null
  errorMessage: string | null
  tokensUsed: number
  createdAt: string
  updatedAt: string
}

export interface BackgroundAiProgressEntry {
  id: string
  kind: 'status' | 'stream'
  title: string
  content: string
  createdAt: string
}

export interface BackgroundAiJob {
  id: string
  kind: 'extraction'
  novelId: string
  novelTitle: string
  chapterId: string
  chapterTitle: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  triggerType: 'auto_save' | 'manual' | 'generation_accept'
  errorMessage: string | null
  stageLabel: string
  detailText: string
  previewText: string
  progressEntries: BackgroundAiProgressEntry[]
  createdAt: string
  updatedAt: string
}

export type LocalAiTaskKind =
  | 'generate-chapter'
  | 'continue-writing'
  | 'rewrite-selection'
  | 'expand-selection'
  | 'polish-selection'
  | 'chat-assist'
  | 'style-guide-extraction'
  | 'worldbook-assistant'

export interface AiTaskItem {
  id: string
  source: 'server' | 'local'
  kind: 'extraction' | LocalAiTaskKind
  title: string
  novelId: string
  novelTitle: string
  chapterId: string
  chapterTitle: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  stageLabel: string
  detailText: string
  previewText: string
  progressEntries: BackgroundAiProgressEntry[]
  errorMessage: string | null
  createdAt: string
  updatedAt: string
}

export interface ExtractionChange {
  id: string
  jobId: string
  entityType: 'character' | 'world_entry' | 'event'
  changeType: 'create' | 'update' | 'conflict'
  entityId: string | null
  proposedData: Record<string, unknown>
  status: 'pending' | 'accepted' | 'rejected' | 'modified'
  createdAt: string
  updatedAt: string
}

export interface ManualExtractionResultItem {
  changeId: string
  entityType: 'character' | 'world_entry' | 'event'
  changeType: 'create' | 'update' | 'conflict'
  title: string
  summary: string
  chapterTitle: string
}

export interface ManualExtractionResult {
  entityType: 'character' | 'world_entry' | 'event'
  processedChapters: number
  skippedChapters: number
  reusedChapters: number
  failedChapters: string[]
  totalChanges: number
  pendingChanges: number
  acceptedChanges: number
  items: ManualExtractionResultItem[]
}

export interface WorldbookAssistantResult {
  reply: string
  items: Array<{
    action: 'create' | 'update' | 'delete'
    name: string
    category: string
    summary: string
  }>
}

export interface StyleGuideExtractionResult {
  novel: Novel
  styleGuide: string
  chaptersUsed: number
  sourceWordCount: number
}

export interface UsageLog {
  id: string
  userId: string
  novelId: string | null
  chapterId: string | null
  actionType: string
  model: string
  inputTokens: number
  outputTokens: number
  totalTokens: number
  apiKeySource: 'platform' | 'user_own' | 'mock'
  platformKeyId: string | null
  durationMs: number
  createdAt: string
}

export interface PlatformApiKey {
  id: string
  name: string
  apiBase: string
  modelName: string
  weight: number
  status: 'active' | 'disabled' | 'error'
  dailyCalls: number
  dailyTokens: number
  totalTokens: number
  lastError: string | null
  createdAt: string
  updatedAt: string
}

export interface ApiKeyTestResult {
  ok: boolean
  apiBase: string
  model: string
  message: string
}

export interface AuditLog {
  id: string
  operatorId: string | null
  action: string
  detail: Record<string, unknown>
  targetType: string
  targetId: string | null
  ipAddress: string | null
  createdAt: string
}

export interface SystemConfig {
  id: string
  key: string
  value: unknown
  description: string
  createdAt: string
  updatedAt: string
}

export interface SessionPayload {
  user: SafeUser
  availableModels: ModelOption[]
  defaultModel: string
  announcement: string
}

export interface AuthResult {
  accessToken: string
  refreshToken: string
  user: SafeUser
}

export interface ToastMessage {
  id: string
  tone: 'info' | 'success' | 'warning' | 'error'
  title: string
  body?: string
}
