import type {
  AuditLogDto,
  AuditLogRow,
  ChapterDto,
  ChapterRow,
  CharacterDto,
  CharacterRow,
  ExtractionChangeDto,
  ExtractionChangeRow,
  ExtractionJobDto,
  ExtractionJobRow,
  NovelEventDto,
  NovelDto,
  NovelRow,
  NovelEventRow,
  PlatformApiKeyDto,
  PlatformApiKeyRow,
  PresetDto,
  PresetListItemDto,
  PresetRow,
  PresetSettingsBlob,
  PresetSettingsDto,
  SafeUser,
  SnapshotDto,
  SnapshotRow,
  SystemConfigDto,
  SystemConfigRow,
  UsageLogDto,
  UsageLogRow,
  UserPresetSettingsRow,
  UserRow,
  WorldEntryDto,
  WorldEntryRow,
} from '../types/domain.js'
import { resolveParsedPreset } from '../engines/preset-parser.js'
import { toIsoString } from '../utils/time.js'

export function toSafeUser(row: UserRow): SafeUser {
  return {
    id: row.id,
    username: row.username,
    nickname: row.nickname,
    avatarUrl: row.avatar_url,
    role: row.role,
    status: row.status,
    ownApiBase: row.own_api_base,
    ownApiModel: row.own_api_model,
    dailyTokenLimit: row.daily_token_limit,
    dailyTokenUsed: row.daily_token_used,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toNovelDto(row: NovelRow): NovelDto {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    styleGuide: row.style_guide,
    presetId: row.preset_id,
    wordCountTarget: row.word_count_target,
    status: row.status,
    characterTemplate: row.character_template,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toChapterDto(row: ChapterRow): ChapterDto {
  return {
    id: row.id,
    novelId: row.novel_id,
    orderIndex: row.order_index,
    title: row.title,
    content: row.content,
    plotDirective: row.plot_directive,
    wordCount: row.word_count,
    status: row.status,
    generationLog: row.generation_log,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toSnapshotDto(row: SnapshotRow): SnapshotDto {
  return {
    id: row.id,
    chapterId: row.chapter_id,
    content: row.content,
    triggerType: row.trigger_type,
    createdAt: toIsoString(row.created_at),
  }
}

export function toWorldEntryDto(row: WorldEntryRow): WorldEntryDto {
  return {
    id: row.id,
    novelId: row.novel_id,
    category: row.category,
    name: row.name,
    keywords: row.keywords,
    content: row.content,
    sourceChapter: row.source_chapter,
    autoExtracted: row.auto_extracted,
    confidence: row.confidence,
    isConfirmed: row.is_confirmed,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toCharacterDto(row: CharacterRow): CharacterDto {
  return {
    id: row.id,
    novelId: row.novel_id,
    name: row.name,
    aliases: row.aliases,
    description: row.description,
    personality: row.personality,
    relationships: row.relationships,
    arcSummary: row.arc_summary,
    firstAppear: row.first_appear,
    lastAppear: row.last_appear,
    status: row.status,
    extraProfile: row.extra_profile,
    fieldLocks: row.field_locks,
    autoExtracted: row.auto_extracted,
    isConfirmed: row.is_confirmed,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toNovelEventDto(row: NovelEventRow): NovelEventDto {
  return {
    id: row.id,
    novelId: row.novel_id,
    title: row.title,
    keywords: row.keywords,
    summary: row.summary,
    sourceChapter: row.source_chapter,
    autoExtracted: row.auto_extracted,
    confidence: row.confidence,
    isConfirmed: row.is_confirmed,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toPresetDto(row: PresetRow): PresetDto {
  const parsedConfig = resolveParsedPreset(row.raw_json, row.parsed_config)

  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    rawJson: row.raw_json,
    parsedConfig,
    modelParams: parsedConfig.modelParams,
    isDefault: row.is_default,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toPresetListItemDto(row: PresetRow & { has_custom_settings?: boolean }): PresetListItemDto {
  const parsedConfig = resolveParsedPreset(row.raw_json, row.parsed_config)

  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description,
    promptCount: parsedConfig.prompts.length,
    isDefault: row.is_default,
    hasCustomSettings: row.has_custom_settings ?? false,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toPresetSettingsDto(row: UserPresetSettingsRow): PresetSettingsDto {
  return {
    id: row.id,
    userId: row.user_id,
    presetId: row.preset_id,
    settings: row.settings,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toExtractionJobDto(row: ExtractionJobRow): ExtractionJobDto {
  return {
    id: row.id,
    novelId: row.novel_id,
    chapterId: row.chapter_id,
    status: row.status,
    triggerType: row.trigger_type,
    result: row.result,
    errorMessage: row.error_message,
    tokensUsed: row.tokens_used,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toExtractionChangeDto(row: ExtractionChangeRow): ExtractionChangeDto {
  return {
    id: row.id,
    jobId: row.job_id,
    entityType: row.entity_type,
    changeType: row.change_type,
    entityId: row.entity_id,
    proposedData: row.proposed_data,
    status: row.status,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toPlatformApiKeyDto(row: PlatformApiKeyRow): PlatformApiKeyDto {
  return {
    id: row.id,
    name: row.name,
    apiBase: row.api_base,
    modelName: row.model_name,
    weight: row.weight,
    status: row.status,
    dailyCalls: row.daily_calls,
    dailyTokens: row.daily_tokens,
    totalTokens: row.total_tokens,
    lastError: row.last_error,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}

export function toUsageLogDto(row: UsageLogRow): UsageLogDto {
  return {
    id: row.id,
    userId: row.user_id,
    novelId: row.novel_id,
    chapterId: row.chapter_id,
    actionType: row.action_type,
    model: row.model,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    totalTokens: row.total_tokens,
    apiKeySource: row.api_key_source,
    platformKeyId: row.platform_key_id,
    durationMs: row.duration_ms,
    createdAt: toIsoString(row.created_at),
  }
}

export function toAuditLogDto(row: AuditLogRow): AuditLogDto {
  return {
    id: row.id,
    operatorId: row.operator_id,
    action: row.action,
    detail: row.detail,
    targetType: row.target_type,
    targetId: row.target_id,
    ipAddress: row.ip_address,
    createdAt: toIsoString(row.created_at),
  }
}

export function toSystemConfigDto(row: SystemConfigRow): SystemConfigDto {
  return {
    id: row.id,
    key: row.key,
    value: row.value,
    description: row.description,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }
}
