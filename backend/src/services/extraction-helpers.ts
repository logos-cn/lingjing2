import { z } from 'zod'

import type {
  CharacterRow,
  ExtractionChangeType,
  ExtractionEntityType,
  NovelEventRow,
  PromptMessage,
  WorldEntryRow,
} from '../types/domain.js'
import { clipText } from '../utils/text.js'

export interface ExtractionCharacterCandidate {
  name: string
  aliases: string[]
  description: string
  personality: string
  relationships: Array<{ target: string; relation: string; detail?: string }>
  arcSummary: string
  firstAppear: string | null
  lastAppear: string | null
  status: CharacterRow['status']
  confidence: number
}

export interface ExtractionWorldEntryCandidate {
  category: string
  name: string
  keywords: string[]
  content: string
  confidence: number
}

export interface ExtractionEventCandidate {
  title: string
  summary: string
  keywords: string[]
  confidence: number
}

export interface ExtractionPayload {
  characters: ExtractionCharacterCandidate[]
  worldEntries: ExtractionWorldEntryCandidate[]
  events: ExtractionEventCandidate[]
}

interface ExtractionChapterPacket {
  title: string
  plotDirective?: string
  content: string
}

export interface PreparedExtractionChange {
  entityType: ExtractionEntityType
  changeType: ExtractionChangeType
  entityId: string | null
  proposedData: Record<string, unknown>
}

type MatchSeverity = 'critical' | 'warning' | 'info'

interface ExtractionConflictDetail {
  field: string
  current: unknown
  suggested: unknown
  reason?: string
  severity?: MatchSeverity
}

interface MatchDiagnostic {
  score: number
  threshold: number
  factors: Record<string, number>
  matched: boolean
}

/** 上下文感知评分的上下文参数 */
export interface ExtractionMatchContext {
  chapterTitle?: string
  novelId?: string
  allExistingCharacters?: CharacterRow[]
  allExistingWorldEntries?: WorldEntryRow[]
  allExistingEvents?: NovelEventRow[]
}

/** 消歧函数的上下文 */
export interface DisambiguateContext {
  chapterTitle?: string
  allExistingCharacters?: CharacterRow[]
  allExistingWorldEntries?: WorldEntryRow[]
  allExistingEvents?: NovelEventRow[]
}

/** 消歧候选匹配项 */
export interface CloseMatch<T = unknown> {
  match: T
  score: number
  factors: Record<string, number>
}

const SCORE_THRESHOLDS = {
  character: { strong: 0.92, normal: 0.84, weak: 0.74 },
  worldEntry: { strong: 0.90, normal: 0.80, weak: 0.68 },
  event: { strong: 0.93, normal: 0.84, weak: 0.72 },
} as const

const FACTOR_WEIGHTS = {
  exactName: 1.0,
  strongKeySimilarity: 0.94,
  moderateKeySimilarity: 0.78,
  contentOverlap: 0.72,
  relationshipOverlap: 0.76,
  keywordOverlap: 0.70,
  categoryMatch: 0.15,
  sameSource: 0.18,
  differentSource: -0.22,
  confidence: 0.08,
  timelineProximity: 0.10,
}

const CHARACTER_TITLE_SUFFIXES = [
  '队长',
  '将军',
  '老师',
  '先生',
  '女士',
  '大人',
  '公子',
  '小姐',
  '师兄',
  '师姐',
  '师父',
  '统领',
  '团长',
  '长老',
]

function cleanText(value: string | null | undefined) {
  return (value ?? '')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function hasSameSourceChapter(left: string | null | undefined, right: string | null | undefined) {
  const leftKey = cleanText(left)
  const rightKey = cleanText(right)
  return Boolean(leftKey && rightKey && leftKey === rightKey)
}

function hasDifferentSourceChapter(left: string | null | undefined, right: string | null | undefined) {
  const leftKey = cleanText(left)
  const rightKey = cleanText(right)
  return Boolean(leftKey && rightKey && leftKey !== rightKey)
}

function uniqueCleanStrings(values: string[]) {
  const seen = new Set<string>()
  const result: string[] = []

  for (const value of values) {
    const cleaned = cleanText(value)
    const normalized = normalizeEntityKey(cleaned)
    if (!cleaned || !normalized || seen.has(normalized)) {
      continue
    }
    seen.add(normalized)
    result.push(cleaned)
  }

  return result
}

function clampConfidence(value: number | null | undefined, fallback = 0.7) {
  const numeric = Number.isFinite(value) ? Number(value) : fallback
  return Math.max(0, Math.min(1, numeric))
}

const relationshipSchema = z
  .object({
    target: z.string().min(1),
    relation: z.string().min(1),
    detail: z.string().optional(),
  })
  .passthrough()
  .transform((item) => ({
    target: cleanText(item.target),
    relation: cleanText(item.relation),
    ...(cleanText(item.detail) ? { detail: cleanText(item.detail) } : {}),
  }))

const characterCandidateSchema = z
  .object({
    name: z.string().min(1),
    aliases: z.array(z.string()).optional(),
    description: z.string().optional(),
    personality: z.string().optional(),
    relationships: z.array(relationshipSchema).optional(),
    arcSummary: z.string().optional(),
    arc_summary: z.string().optional(),
    firstAppear: z.string().nullable().optional(),
    first_appear: z.string().nullable().optional(),
    lastAppear: z.string().nullable().optional(),
    last_appear: z.string().nullable().optional(),
    status: z.enum(['active', 'deceased', 'departed', 'unknown']).optional(),
    confidence: z.coerce.number().optional(),
  })
  .passthrough()
  .transform((item): ExtractionCharacterCandidate => ({
    name: cleanText(item.name),
    aliases: uniqueCleanStrings(item.aliases ?? []),
    description: cleanText(item.description),
    personality: cleanText(item.personality),
    relationships: dedupeRelationships(item.relationships ?? []),
    arcSummary: cleanText(item.arcSummary ?? item.arc_summary),
    firstAppear: cleanText(item.firstAppear ?? item.first_appear) || null,
    lastAppear: cleanText(item.lastAppear ?? item.last_appear) || null,
    status: item.status ?? 'unknown',
    confidence: clampConfidence(item.confidence),
  }))

const worldEntryCandidateSchema = z
  .object({
    category: z.string().optional(),
    name: z.string().min(1),
    keywords: z.array(z.string()).optional(),
    content: z.string().optional(),
    confidence: z.coerce.number().optional(),
  })
  .passthrough()
  .transform((item): ExtractionWorldEntryCandidate => ({
    category: cleanText(item.category) || 'world',
    name: cleanText(item.name),
    keywords: uniqueCleanStrings(item.keywords ?? []),
    content: clipText(cleanText(item.content), 400),
    confidence: clampConfidence(item.confidence),
  }))

const worldEntryProposalSchema = z
  .object({
    category: z.string().optional(),
    name: z.string().min(1),
    keywords: z.array(z.string()).optional(),
    content: z.string().optional(),
    confidence: z.coerce.number().optional(),
    sourceChapter: z.string().optional(),
    source_chapter: z.string().optional(),
  })
  .passthrough()
  .transform((item) => ({
    category: cleanText(item.category) || 'world',
    name: cleanText(item.name),
    keywords: uniqueCleanStrings(item.keywords ?? []),
    content: clipText(cleanText(item.content), 400),
    confidence: clampConfidence(item.confidence),
    sourceChapter: cleanText(item.sourceChapter ?? item.source_chapter) || null,
  }))

const eventCandidateSchema = z
  .object({
    title: z.string().min(1),
    summary: z.string().optional(),
    keywords: z.array(z.string()).optional(),
    confidence: z.coerce.number().optional(),
  })
  .passthrough()
  .transform((item): ExtractionEventCandidate => ({
    title: cleanText(item.title),
    summary: cleanText(item.summary),
    keywords: uniqueCleanStrings(item.keywords ?? []),
    confidence: clampConfidence(item.confidence, 0.6),
  }))

const extractionPayloadSchema = z
  .object({
    characters: z.array(characterCandidateSchema).optional(),
    worldEntries: z.array(worldEntryCandidateSchema).optional(),
    world_entries: z.array(worldEntryCandidateSchema).optional(),
    events: z.array(eventCandidateSchema).optional(),
  })
  .passthrough()
  .transform((item): ExtractionPayload => ({
    characters: dedupeCharacterCandidates(item.characters ?? []),
    worldEntries: dedupeWorldEntryCandidates(item.worldEntries ?? item.world_entries ?? []),
    events: dedupeEventCandidates(item.events ?? []),
  }))

export function normalizeEntityKey(value: string) {
  return cleanText(value)
    .toLocaleLowerCase('zh-CN')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
}

function buildTextTokenSet(value: string | null | undefined) {
  const normalized = normalizeEntityKey(value ?? '')
  if (!normalized) {
    return new Set<string>()
  }

  if (normalized.length <= 2) {
    return new Set(Array.from(normalized))
  }

  const tokens = new Set<string>()
  for (let index = 0; index < normalized.length - 1; index += 1) {
    tokens.add(normalized.slice(index, index + 2))
  }
  return tokens
}

function calculateTokenSetSimilarity(left: string | null | undefined, right: string | null | undefined) {
  const leftTokens = buildTextTokenSet(left)
  const rightTokens = buildTextTokenSet(right)

  if (leftTokens.size === 0 || rightTokens.size === 0) {
    return 0
  }

  let shared = 0
  for (const token of leftTokens) {
    if (rightTokens.has(token)) {
      shared += 1
    }
  }

  return shared / Math.min(leftTokens.size, rightTokens.size)
}

function normalizeCharacterIdentityKeys(value: string) {
  const normalized = normalizeEntityKey(value)
  if (!normalized) {
    return []
  }

  const result = new Set<string>([normalized])
  for (const suffix of CHARACTER_TITLE_SUFFIXES) {
    const normalizedSuffix = normalizeEntityKey(suffix)
    if (
      normalizedSuffix &&
      normalized.endsWith(normalizedSuffix) &&
      normalized.length - normalizedSuffix.length >= 2
    ) {
      result.add(normalized.slice(0, normalized.length - normalizedSuffix.length))
    }
  }

  return Array.from(result)
}

function collectCharacterIdentityKeys(values: string[]) {
  return Array.from(
    new Set(
      values
        .flatMap((value) => normalizeCharacterIdentityKeys(value))
        .filter(Boolean),
    ),
  )
}

function calculateKeySimilarity(left: string, right: string) {
  if (!left || !right) {
    return 0
  }

  if (left === right) {
    return 1
  }

  const shorter = left.length <= right.length ? left : right
  const longer = left.length > right.length ? left : right
  if (shorter.length >= 2 && longer.includes(shorter)) {
    return Math.max(0.84, shorter.length / longer.length)
  }

  return Math.max(calculateTokenSetSimilarity(left, right), calculateTextOverlap(left, right))
}

function findBestKeySimilarity(left: string[], right: string[]) {
  let best = 0

  for (const candidate of left) {
    for (const existing of right) {
      best = Math.max(best, calculateKeySimilarity(candidate, existing))
    }
  }

  return best
}

function calculateKeyOverlapRatio(left: string[], right: string[], minimumSimilarity = 0.9) {
  if (left.length === 0 || right.length === 0) {
    return 0
  }

  let matches = 0
  for (const candidate of left) {
    if (right.some((existing) => calculateKeySimilarity(candidate, existing) >= minimumSimilarity)) {
      matches += 1
    }
  }

  return matches / Math.min(left.length, right.length)
}

function calculateCJKPhraseSimilarity(left: string, right: string) {
  if (left === right) return 1
  if (!left || !right) return 0

  const leftBigrams = new Set<string>()
  const rightBigrams = new Set<string>()

  for (let i = 0; i < left.length - 1; i++) {
    leftBigrams.add(left.slice(i, i + 2))
  }
  for (let i = 0; i < right.length - 1; i++) {
    rightBigrams.add(right.slice(i, i + 2))
  }

  if (leftBigrams.size === 0 && rightBigrams.size === 0) return left === right ? 1 : 0
  if (leftBigrams.size === 0 || rightBigrams.size === 0) return 0

  let shared = 0
  for (const bigram of leftBigrams) {
    if (rightBigrams.has(bigram)) shared++
  }

  const jaccard = shared / (leftBigrams.size + rightBigrams.size - shared)
  const containment = shared / Math.min(leftBigrams.size, rightBigrams.size)
  return Math.max(jaccard, containment)
}

function calculateSemanticTextSimilarity(left: string, right: string) {
  const leftNorm = normalizeEntityKey(left)
  const rightNorm = normalizeEntityKey(right)
  if (!leftNorm || !rightNorm) return 0

  const cjkScore = calculateCJKPhraseSimilarity(leftNorm, rightNorm)
  const tokenScore = calculateTokenSetSimilarity(leftNorm, rightNorm)
  const overlapScore = calculateTextOverlap(leftNorm, rightNorm)

  return cjkScore * 0.5 + tokenScore * 0.3 + overlapScore * 0.2
}

function scoreCharacterMatch(
  candidate: ExtractionCharacterCandidate,
  existing: CharacterRow,
  candidateKeys: string[],
  existingKeys: string[],
  context?: ExtractionMatchContext,
): { score: number; factors: Record<string, number> } {
  const factors: Record<string, number> = {}
  let score = 0

  if (candidateKeys.some((k) => normalizeEntityKey(existing.name) === k)) {
    factors.exactName = FACTOR_WEIGHTS.exactName
    score = Math.max(score, FACTOR_WEIGHTS.exactName)
  }

  const bestKeySimilarity = findBestKeySimilarity(candidateKeys, existingKeys)
  factors.keySimilarity = bestKeySimilarity
  if (bestKeySimilarity >= 0.96) {
    score = Math.max(score, FACTOR_WEIGHTS.strongKeySimilarity)
  } else if (bestKeySimilarity >= 0.84) {
    score = Math.max(score, bestKeySimilarity * FACTOR_WEIGHTS.moderateKeySimilarity)
  } else if (bestKeySimilarity >= 0.70) {
    score = Math.max(score, bestKeySimilarity * 0.55)
  }

  const relationshipOverlap = calculateKeyOverlapRatio(
    candidate.relationships.map((r) => normalizeEntityKey(r.target)).filter(Boolean),
    existing.relationships.map((r) => normalizeEntityKey(r.target)).filter(Boolean),
    0.92,
  )
  factors.relationshipOverlap = relationshipOverlap
  if (relationshipOverlap >= 0.75) {
    score = Math.max(score, FACTOR_WEIGHTS.relationshipOverlap + (relationshipOverlap - 0.75) * 0.2)
  } else if (relationshipOverlap >= 0.5) {
    score = Math.max(score, relationshipOverlap * 0.6)
  }

  const descriptionSimilarity = calculateSemanticTextSimilarity(candidate.description, existing.description)
  const personalitySimilarity = calculateSemanticTextSimilarity(candidate.personality, existing.personality)
  const arcSimilarity = calculateSemanticTextSimilarity(candidate.arcSummary, existing.arc_summary)
  const narrativeSimilarity = Math.max(descriptionSimilarity, personalitySimilarity, arcSimilarity)
  factors.narrativeSimilarity = narrativeSimilarity

  if (bestKeySimilarity >= 0.70 && narrativeSimilarity >= 0.45) {
    score = Math.max(score, 0.82 + (narrativeSimilarity - 0.45) * 0.15)
  }

  if (candidate.confidence > 0) {
    score += Math.min(candidate.confidence * FACTOR_WEIGHTS.confidence, 0.08)
  }

  // === 上下文感知评分增强 ===
  if (context) {
    // a. 共现奖励：候选实体的关系指向已知实体
    const knownCharacters = context.allExistingCharacters ?? []
    if (knownCharacters.length > 0) {
      const knownKeys = new Set(knownCharacters.map((c) => normalizeEntityKey(c.name)))
      const candidateRelationTargets = candidate.relationships.map((r) => normalizeEntityKey(r.target))
      const coOccurrenceCount = candidateRelationTargets.filter((t) => knownKeys.has(t)).length
      if (coOccurrenceCount > 0) {
        const coOccurrenceBonus = Math.min(coOccurrenceCount * 0.03, 0.06)
        score += coOccurrenceBonus
        factors.coOccurrenceBonus = coOccurrenceBonus
      }
    }

    // b. 风格一致性：描述长度和用词复杂度对比
    if (candidate.description && existing.description) {
      const candidateDescLen = cleanText(candidate.description).length
      const existingDescLen = cleanText(existing.description).length

      if (candidateDescLen > 0 && existingDescLen > 0) {
        const lengthRatio = Math.min(candidateDescLen, existingDescLen) / Math.max(candidateDescLen, existingDescLen)
        // 长度比例相近 → 风格一致
        if (lengthRatio >= 0.5) {
          score += 0.02
          factors.genreConsistency = 0.02
        }
      }
    }
  }

  return { score, factors }
}

function scoreWorldEntryMatch(
  candidate: ExtractionWorldEntryCandidate,
  existing: WorldEntryRow,
  candidateKeys: string[],
  existingKeys: string[],
  context?: ExtractionMatchContext,
): { score: number; factors: Record<string, number> } {
  const factors: Record<string, number> = {}
  let score = 0

  if (normalizeEntityKey(existing.name) === normalizeEntityKey(candidate.name)) {
    factors.exactName = FACTOR_WEIGHTS.exactName
    score = Math.max(score, FACTOR_WEIGHTS.exactName)
  }

  const bestKeySimilarity = findBestKeySimilarity(candidateKeys, existingKeys)
  factors.keySimilarity = bestKeySimilarity
  if (bestKeySimilarity >= 0.93) {
    score = Math.max(score, FACTOR_WEIGHTS.strongKeySimilarity)
  } else if (bestKeySimilarity >= 0.82) {
    score = Math.max(score, bestKeySimilarity * FACTOR_WEIGHTS.moderateKeySimilarity)
  }

  const keywordOverlap = calculateKeyOverlapRatio(candidateKeys, existingKeys, 0.85)
  factors.keywordOverlap = keywordOverlap
  if (keywordOverlap >= 0.6) {
    score = Math.max(score, FACTOR_WEIGHTS.keywordOverlap + (keywordOverlap - 0.6) * 0.2)
  }

  const contentSimilarity = calculateSemanticTextSimilarity(candidate.content, existing.content)
  factors.contentSimilarity = contentSimilarity

  const categoryCompatible = areWorldCategoriesCompatible(existing.category, candidate.category)
  const sameCategory = normalizeEntityKey(existing.category) === normalizeEntityKey(candidate.category)
  factors.categoryMatch = sameCategory ? 1 : categoryCompatible ? 0.5 : 0

  if (categoryCompatible && contentSimilarity >= 0.60) {
    score = Math.max(score, 0.80 + (contentSimilarity - 0.60) * 0.15)
  }

  if (categoryCompatible && bestKeySimilarity >= 0.68 && contentSimilarity >= 0.38) {
    score = Math.max(score, 0.82 + (bestKeySimilarity - 0.68) * 0.1 + (contentSimilarity - 0.38) * 0.1)
  }

  if (!categoryCompatible) {
    score -= 0.20
  } else if (sameCategory) {
    score += FACTOR_WEIGHTS.categoryMatch
  }

  if (candidate.confidence > 0) {
    score += Math.min(candidate.confidence * FACTOR_WEIGHTS.confidence, 0.08)
  }

  // === 上下文感知评分增强 ===
  if (context) {
    // c. 结构性角色匹配：检查 category 层级
    const existingEntries = context.allExistingWorldEntries ?? []
    const candidateCat = normalizeEntityKey(candidate.category)
    const existingCat = normalizeEntityKey(existing.category)

    // 层级关系定义 (parent -> children)
    const categoryHierarchy: Record<string, string[]> = {
      location: ['city', 'building', 'region', 'landmark', 'room'],
      faction: ['clan', 'guild', 'army', 'organization'],
      person: ['npc', 'historicalfigure', 'legend'],
    }

    if (candidateCat === existingCat || categoryCompatible) {
      // 检查是否是已知子类匹配
      const parentCategory = Object.keys(categoryHierarchy).find(
        (parent) =>
          (candidateCat === parent || existingCat === parent) &&
          (categoryHierarchy[parent].includes(candidateCat) || categoryHierarchy[parent].includes(existingCat)),
      )
      if (parentCategory) {
        score += 0.03
        factors.structuralRoleMatch = 0.03
      }
    }

    // a. 共现奖励：检查关键词是否指向已知世界书条目
    if (existingEntries.length > 0) {
      const knownEntryNames = new Set(existingEntries.map((e) => normalizeEntityKey(e.name)))
      const hasCoOccurrence = candidate.keywords.some(
        (kw) => normalizeEntityKey(kw) !== normalizeEntityKey(candidate.name) && knownEntryNames.has(normalizeEntityKey(kw)),
      )
      if (hasCoOccurrence) {
        score += 0.04
        factors.coOccurrenceBonus = 0.04
      }
    }
  }

  return { score, factors }
}

function scoreEventMatch(
  candidate: ExtractionEventCandidate,
  existing: NovelEventRow,
  candidateKeys: string[],
  existingKeys: string[],
  sourceChapter?: string,
  context?: ExtractionMatchContext,
): { score: number; factors: Record<string, number> } {
  const factors: Record<string, number> = {}
  let score = 0

  if (normalizeEntityKey(existing.title) === normalizeEntityKey(candidate.title)) {
    factors.exactName = FACTOR_WEIGHTS.exactName
    score = Math.max(score, FACTOR_WEIGHTS.exactName)
  }

  const bestKeySimilarity = findBestKeySimilarity(candidateKeys, existingKeys)
  factors.keySimilarity = bestKeySimilarity
  if (bestKeySimilarity >= 0.93) {
    score = Math.max(score, FACTOR_WEIGHTS.strongKeySimilarity)
  } else if (bestKeySimilarity >= 0.80) {
    score = Math.max(score, bestKeySimilarity * FACTOR_WEIGHTS.moderateKeySimilarity)
  }

  const keywordOverlap = calculateKeyOverlapRatio(candidateKeys, existingKeys, 0.85)
  factors.keywordOverlap = keywordOverlap
  if (keywordOverlap >= 0.6) {
    score = Math.max(score, FACTOR_WEIGHTS.keywordOverlap + (keywordOverlap - 0.6) * 0.2)
  }

  const summarySimilarity = calculateSemanticTextSimilarity(candidate.summary, existing.summary)
  factors.summarySimilarity = summarySimilarity
  if (summarySimilarity >= 0.65) {
    score = Math.max(score, 0.86 + (summarySimilarity - 0.65) * 0.15)
  } else if (summarySimilarity >= 0.45) {
    score = Math.max(score, summarySimilarity * 0.8)
  }

  if (hasSameSourceChapter(existing.source_chapter, sourceChapter)) {
    factors.sameSource = 1
    if (summarySimilarity >= 0.38 || bestKeySimilarity >= 0.72) {
      score = Math.max(score, 0.88)
    }
  }

  if (hasDifferentSourceChapter(existing.source_chapter, sourceChapter)) {
    factors.differentSource = 1
    if (summarySimilarity < 0.68) {
      score -= 0.26
    }
    if (bestKeySimilarity < 0.88) {
      score -= 0.14
    }
  }

  if (candidate.confidence > 0) {
    score += Math.min(candidate.confidence * FACTOR_WEIGHTS.confidence, 0.08)
  }

  // === 上下文感知评分增强 ===
  if (context) {
    // a. 共现奖励：事件关键词指向已知实体
    const knownCharacters = context.allExistingCharacters ?? []
    const knownWorldEntries = context.allExistingWorldEntries ?? []
    if (knownCharacters.length > 0 || knownWorldEntries.length > 0) {
      const knownCharNames = new Set(knownCharacters.map((c) => normalizeEntityKey(c.name)))
      const knownEntryNames = new Set(knownWorldEntries.map((e) => normalizeEntityKey(e.name)))
      const coOccurrenceCount = candidate.keywords.filter(
        (kw) => knownCharNames.has(normalizeEntityKey(kw)) || knownEntryNames.has(normalizeEntityKey(kw)),
      ).length
      if (coOccurrenceCount > 0) {
        const coOccurrenceBonus = Math.min(coOccurrenceCount * 0.03, 0.06)
        score += coOccurrenceBonus
        factors.coOccurrenceBonus = coOccurrenceBonus
      }
    }
  }

  return { score, factors }
}

function severityFromScoreDelta(delta: number): MatchSeverity {
  if (delta <= 0.04) return 'critical'
  if (delta <= 0.12) return 'warning'
  return 'info'
}

function isGenericWorldCategory(value: string | null | undefined) {
  return normalizeEntityKey(value ?? '') === 'world'
}

function areWorldCategoriesCompatible(left: string | null | undefined, right: string | null | undefined) {
  const leftKey = normalizeEntityKey(left ?? '')
  const rightKey = normalizeEntityKey(right ?? '')

  if (!leftKey || !rightKey) {
    return true
  }

  if (leftKey === rightKey) {
    return true
  }

  return isGenericWorldCategory(leftKey) || isGenericWorldCategory(rightKey)
}

function isMinorCanonicalVariation(current: string | null | undefined, suggested: string | null | undefined) {
  const currentKey = normalizeEntityKey(current ?? '')
  const suggestedKey = normalizeEntityKey(suggested ?? '')

  if (!currentKey || !suggestedKey) {
    return false
  }

  if (currentKey === suggestedKey) {
    return true
  }

  const shorter = currentKey.length <= suggestedKey.length ? currentKey : suggestedKey
  const longer = currentKey.length > suggestedKey.length ? currentKey : suggestedKey
  if (shorter.length >= 2 && longer.includes(shorter)) {
    return true
  }

  return Math.max(calculateTokenSetSimilarity(currentKey, suggestedKey), calculateTextOverlap(currentKey, suggestedKey)) >= 0.72
}

function mergeTextField(current: string | null | undefined, incoming: string | null | undefined) {
  const currentText = cleanText(current)
  const incomingText = cleanText(incoming)

  if (!incomingText) {
    return currentText
  }

  if (!currentText) {
    return incomingText
  }

  if (currentText.includes(incomingText)) {
    return currentText
  }

  if (incomingText.includes(currentText)) {
    return incomingText
  }

  return `${currentText}\n${incomingText}`
}

function collectNormalizedKeys(values: string[]) {
  return Array.from(
    new Set(
      values
        .map((value) => normalizeEntityKey(value))
        .filter(Boolean),
    ),
  )
}

function calculateTextOverlap(left: string | null | undefined, right: string | null | undefined) {
  const leftChars = new Set(Array.from(normalizeEntityKey(left ?? '')))
  const rightChars = new Set(Array.from(normalizeEntityKey(right ?? '')))

  if (leftChars.size === 0 || rightChars.size === 0) {
    return 0
  }

  let shared = 0
  for (const char of leftChars) {
    if (rightChars.has(char)) {
      shared += 1
    }
  }

  return shared / Math.min(leftChars.size, rightChars.size)
}

function looksLikeSupplementalText(value: string) {
  const normalized = cleanText(value)
  return ['也是', '并且', '同时', '此外', '另外', '亦是', '还是'].some((prefix) => normalized.startsWith(prefix))
}

/**
 * 语义冲突检测
 *
 * 使用 CJK 词组重叠率 + token 集相似度的加权融合，
 * 区分"补充性增量"（无冲突）和"矛盾性修改"（有冲突）。
 *
 * @returns { hasConflict: boolean, score: number, reason?: string }
 */
export function detectSemanticConflict(
  current: string | null | undefined,
  suggested: string | null | undefined,
): { hasConflict: boolean; score: number; reason?: string } {
  const currentText = cleanText(current)
  const suggestedText = cleanText(suggested)

  if (!currentText || !suggestedText) {
    return { hasConflict: false, score: 0, reason: '无现有文本或建议文本' }
  }

  // 包含关系 — 增量补充
  if (currentText.includes(suggestedText)) {
    return { hasConflict: false, score: 0, reason: '建议文本是现有文本的子集' }
  }
  if (suggestedText.includes(currentText)) {
    return { hasConflict: false, score: 0, reason: '建议文本是现有文本的超集（增量补充）' }
  }

  // 补充性标记词检测
  if (looksLikeSupplementalText(suggestedText)) {
    return { hasConflict: false, score: 0.1, reason: '建议文本以补充标记词开头' }
  }

  // CJK 词组重叠率
  const cjkSim = calculateCJKPhraseSimilarity(
    normalizeEntityKey(currentText),
    normalizeEntityKey(suggestedText),
  )

  // Token 集相似度
  const tokenSim = calculateTokenSetSimilarity(currentText, suggestedText)

  // 文本重叠率
  const overlapScore = calculateTextOverlap(currentText, suggestedText)

  // 加权融合（CJK 词组 0.4 + token 集 0.35 + 字重叠 0.25）
  const weightedScore = cjkSim * 0.4 + tokenSim * 0.35 + overlapScore * 0.25

  // 高相似度 → 无冲突（同一内容的不同表述）
  if (weightedScore >= 0.45) {
    return { hasConflict: false, score: weightedScore, reason: '内容高度相似，属于不同表述' }
  }

  // 中等相似度 → 弱冲突（表述差异）
  if (weightedScore >= 0.25) {
    return { hasConflict: true, score: weightedScore, reason: '内容部分重叠，可能存在表述差异' }
  }

  // 低相似度 → 明确冲突
  return { hasConflict: true, score: weightedScore, reason: '内容差异显著，可能为矛盾性修改' }
}

/**
 * 冲突严重度分类
 *
 * 根据字段类型、实体类型和冲突性质，将冲突分级：
 * - critical: 事实冲突（人名、地点、时间线矛盾）
 * - warning: 描述差异（性格、外貌不同描述）
 * - info: 细节补充（不矛盾但表述不同）
 */
export function classifyConflictSeverity(
  field: string,
  current: unknown,
  suggested: unknown,
  entityType: ExtractionEntityType,
): MatchSeverity {
  // 事实性字段 → critical
  const criticalFields = new Set([
    'name',
    'status',
    'firstAppear',
    'lastAppear',
    'category',
    'sourceChapter',
    'title',
  ])

  // 描述性字段 → warning
  const warningFields = new Set([
    'description',
    'personality',
    'summary',
    'arcSummary',
    'content',
  ])

  // 关系字段特殊处理
  if (field.startsWith('relationships.')) {
    // 关系指向的 target 变化 → critical
    // 关系类型（relation）变化 → critical  
    return 'critical'
  }

  if (criticalFields.has(field)) {
    // 名字变化对任何实体类型都是 critical
    if (field === 'name' || field === 'title') {
      return 'critical'
    }
    // firstAppear/lastAppear 对角色是 critical
    if ((field === 'firstAppear' || field === 'lastAppear') && entityType === 'character') {
      return 'critical'
    }
    // category 对世界书是 critical
    if (field === 'category' && entityType === 'world_entry') {
      return 'critical'
    }
    // sourceChapter 对事件是 critical
    if (field === 'sourceChapter' && entityType === 'event') {
      return 'critical'
    }
    return 'warning'
  }

  if (warningFields.has(field)) {
    // 描述性冲突，检测语义差异程度
    const currentStr = typeof current === 'string' ? current : String(current ?? '')
    const suggestedStr = typeof suggested === 'string' ? suggested : String(suggested ?? '')
    const conflictResult = detectSemanticConflict(currentStr, suggestedStr)

    if (conflictResult.hasConflict && conflictResult.score < 0.15) {
      // 严重语义分歧 → warning
      return 'warning'
    }
    return 'info'
  }

  return 'info'
}

function hasMeaningfulValueConflict(current: string | null | undefined, suggested: string | null | undefined) {
  const currentText = cleanText(current)
  const suggestedText = cleanText(suggested)

  if (!currentText || !suggestedText) {
    return false
  }

  if (currentText.includes(suggestedText) || suggestedText.includes(currentText)) {
    return false
  }

  if (looksLikeSupplementalText(currentText) || looksLikeSupplementalText(suggestedText)) {
    return false
  }

  return Math.max(calculateTextOverlap(currentText, suggestedText), calculateTokenSetSimilarity(currentText, suggestedText)) < 0.22
}

function mergeCharacterRelationships(
  existingRelationships: Array<{ target: string; relation: string; detail?: string }>,
  candidateRelationships: Array<{ target: string; relation: string; detail?: string }>,
) {
  const merged = dedupeRelationships(existingRelationships).map((relationship) => ({ ...relationship }))
  const conflicts: ExtractionConflictDetail[] = []

  for (const relationship of candidateRelationships) {
    const targetKey = normalizeEntityKey(relationship.target)
    const matchedTarget = merged.find((item) => normalizeEntityKey(item.target) === targetKey)

    if (!matchedTarget) {
      merged.push({ ...relationship })
      continue
    }

    if (normalizeEntityKey(matchedTarget.relation) !== normalizeEntityKey(relationship.relation)) {
      conflicts.push({
        field: `relationships.${relationship.target}`,
        current: matchedTarget,
        suggested: relationship,
        reason: '同一目标角色的关系指向不一致',
      })
      continue
    }

    matchedTarget.detail = mergeTextField(matchedTarget.detail, relationship.detail) || undefined
  }

  return {
    relationships: dedupeRelationships(merged),
    conflicts,
  }
}

function dedupeRelationships(relationships: Array<{ target: string; relation: string; detail?: string }>) {
  const seen = new Set<string>()
  const result: Array<{ target: string; relation: string; detail?: string }> = []

  for (const relationship of relationships) {
    const target = cleanText(relationship.target)
    const relation = cleanText(relationship.relation)
    const detail = cleanText(relationship.detail)
    const key = [normalizeEntityKey(target), normalizeEntityKey(relation), normalizeEntityKey(detail)].join('::')

    if (!target || !relation || seen.has(key)) {
      continue
    }

    seen.add(key)
    result.push({
      target,
      relation,
      ...(detail ? { detail } : {}),
    })
  }

  return result
}

function isCharacterFieldLocked(character: Pick<CharacterRow, 'field_locks'>, key: string) {
  return character.field_locks[key] === true
}

function dedupeCharacterCandidates(characters: ExtractionCharacterCandidate[]) {
  const seen = new Set<string>()
  const result: ExtractionCharacterCandidate[] = []

  for (const candidate of characters) {
    const key = normalizeEntityKey(candidate.name)
    if (!key || seen.has(key)) {
      continue
    }
    seen.add(key)
    result.push(candidate)
  }

  return result
}

function dedupeWorldEntryCandidates(entries: ExtractionWorldEntryCandidate[]) {
  const seen = new Set<string>()
  const result: ExtractionWorldEntryCandidate[] = []

  for (const entry of entries) {
    const key = normalizeEntityKey(entry.name)
    if (!key || seen.has(key)) {
      continue
    }
    seen.add(key)
    result.push(entry)
  }

  return result
}

function dedupeEventCandidates(events: ExtractionEventCandidate[]) {
  const seen = new Set<string>()
  const result: ExtractionEventCandidate[] = []

  for (const event of events) {
    const key = normalizeEntityKey(event.title)
    if (!key || seen.has(key)) {
      continue
    }
    seen.add(key)
    result.push(event)
  }

  return result
}

export function extractJsonPayload(text: string) {
  const trimmed = text.trim()
  const balancedObject = (() => {
    const start = trimmed.indexOf('{')
    if (start < 0) {
      return undefined
    }

    let depth = 0
    let inString = false
    let escaped = false

    for (let index = start; index < trimmed.length; index += 1) {
      const char = trimmed[index]
      if (inString) {
        if (escaped) {
          escaped = false
          continue
        }
        if (char === '\\') {
          escaped = true
          continue
        }
        if (char === '"') {
          inString = false
        }
        continue
      }

      if (char === '"') {
        inString = true
        continue
      }

      if (char === '{') {
        depth += 1
      } else if (char === '}') {
        depth -= 1
        if (depth === 0) {
          return trimmed.slice(start, index + 1)
        }
      }
    }

    return undefined
  })()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  const candidateTexts = [
    fenced?.[1],
    trimmed,
    balancedObject,
    (() => {
      const start = trimmed.indexOf('{')
      const end = trimmed.lastIndexOf('}')
      return start >= 0 && end > start ? trimmed.slice(start, end + 1) : undefined
    })(),
  ].filter((value): value is string => Boolean(value))

  for (const candidate of candidateTexts) {
    try {
      return JSON.parse(candidate)
    } catch {
      continue
    }
  }

  throw new Error('无法从模型响应中解析 JSON')
}

export function parseExtractionPayload(text: string) {
  return extractionPayloadSchema.parse(extractJsonPayload(text))
}

export function buildMockExtraction(content: string): ExtractionPayload {
  const paragraph = content.split(/\n+/).find((line) => line.trim()) ?? content
  const summary = clipText(paragraph.trim(), 180)

  return {
    characters: [],
    worldEntries: [],
    events: summary
      ? [
          {
            title: '章节进展',
            summary,
            keywords: ['章节进展'],
            confidence: 0.56,
          },
        ]
      : [],
  }
}

export function buildExtractionMessages(input: {
  novelTitle: string
  novelDescription: string
  chapterTitle?: string
  plotDirective?: string
  chapterContent?: string
  chapters?: ExtractionChapterPacket[]
  characters: CharacterRow[]
  worldEntries: WorldEntryRow[]
  events: NovelEventRow[]
  extractedCharacters?: Array<Record<string, unknown>>
  extractedWorldEntries?: Array<Record<string, unknown>>
  extractedEvents?: Array<Record<string, unknown>>
  targetEntityType?: ExtractionEntityType | 'all'
  maxContentLength?: number
}): PromptMessage[] {
  const isBookScaleRun = (input.chapters?.length ?? 0) > 1
  const contextCharacterLimit = isBookScaleRun ? 80 : 12
  const contextWorldLimit = isBookScaleRun ? 120 : 16
  const contextEventLimit = isBookScaleRun ? 80 : 12
  const chapterPackets =
    input.chapters && input.chapters.length > 0
      ? input.chapters
      : [
          {
            title: input.chapterTitle ?? '当前章节',
            plotDirective: input.plotDirective ?? '',
            content: input.chapterContent ?? '',
          },
        ]

  const characterContext = input.characters.slice(0, contextCharacterLimit).map((item) => ({
    name: item.name,
    aliases: item.aliases,
    description: clipText(item.description, 180),
    personality: clipText(item.personality, 120),
    arcSummary: clipText(item.arc_summary, 120),
    status: item.status,
  }))

  const worldContext = input.worldEntries.slice(0, contextWorldLimit).map((item) => ({
    category: item.category,
    name: item.name,
    keywords: item.keywords,
    content: clipText(item.content, 220),
  }))
  const eventContext = input.events.slice(0, contextEventLimit).map((item) => ({
    title: item.title,
    keywords: item.keywords,
    summary: clipText(item.summary, 220),
  }))
  const extractedCharacterContext = (input.extractedCharacters ?? []).slice(0, contextCharacterLimit).map((item) => ({
    name: cleanText(String(item.name ?? '')),
    aliases: Array.isArray(item.aliases)
      ? item.aliases.map((value) => cleanText(String(value))).filter(Boolean)
      : [],
    description: clipText(cleanText(String(item.description ?? '')), 180),
    personality: clipText(cleanText(String(item.personality ?? '')), 120),
    arcSummary: clipText(cleanText(String(item.arcSummary ?? item.arc_summary ?? '')), 120),
    status: cleanText(String(item.status ?? '')) || 'unknown',
  }))
  const extractedWorldContext = (input.extractedWorldEntries ?? []).slice(0, contextWorldLimit).map((item) => ({
    category: cleanText(String(item.category ?? '')) || 'world',
    name: cleanText(String(item.name ?? '')),
    keywords: Array.isArray(item.keywords)
      ? item.keywords.map((value) => cleanText(String(value))).filter(Boolean)
      : [],
    content: clipText(cleanText(String(item.content ?? '')), 220),
  }))
  const extractedEventContext = (input.extractedEvents ?? []).slice(0, contextEventLimit).map((item) => ({
    title: cleanText(String(item.title ?? '')),
    keywords: Array.isArray(item.keywords)
      ? item.keywords.map((value) => cleanText(String(value))).filter(Boolean)
      : [],
    summary: clipText(cleanText(String(item.summary ?? '')), 220),
  }))

  const chapterContent = clipText(
    chapterPackets
      .map((chapter, index) =>
        [
          `第 ${index + 1} 段章节`,
          `章节标题：${cleanText(chapter.title) || '未命名章节'}`,
          `剧情指导：${cleanText(chapter.plotDirective) || '无'}`,
          '章节正文：',
          cleanText(chapter.content) || '无正文',
        ].join('\n'),
      )
      .join('\n\n====================\n\n'),
    input.maxContentLength ?? 12_000,
  )
  const targetInstruction = (() => {
    switch (input.targetEntityType) {
      case 'character':
        return '本次只整理角色卡。worldEntries 和 events 必须返回空数组。'
      case 'world_entry':
        return '本次只整理世界书。characters 和 events 必须返回空数组。'
      case 'event':
        return '本次只整理事件库。characters 和 worldEntries 必须返回空数组。'
      default:
        return '本次需要同时整理角色卡、世界书和事件库。'
    }
  })()
  const scopeLabel = isBookScaleRun ? `本次输入包含 ${chapterPackets.length} 个待整理章节片段。` : '本次输入是单章正文。'

  return [
    {
      role: 'system',
      content:
        '你是小说知识抽取助手。请从章节正文中提取可复用的角色信息、世界设定和事件摘要。只输出合法 JSON，不要输出解释、Markdown 或代码块。不要编造正文里不存在的设定。若信息不足，可返回空数组。',
    },
    {
      role: 'user',
      content: [
        '请按以下 JSON 结构返回：',
        '{"characters":[{"name":"","aliases":[],"description":"","personality":"","relationships":[{"target":"","relation":"","detail":""}],"arcSummary":"","firstAppear":"","lastAppear":"","status":"unknown","confidence":0.0}],"worldEntries":[{"category":"world","name":"","keywords":[],"content":"","confidence":0.0}],"events":[{"title":"","summary":"","keywords":[],"confidence":0.0}]}',
        '',
        '抽取要求：',
        '1. characters 只保留本章明确出现或信息得到明显补充的角色。',
        '2. worldEntries 提取地点、势力、设定、物品、规则、事件背景等长期有价值的资料。',
        '3. events 只写本章关键推进，不要复述所有情节。',
        '4. confidence 取 0 到 1。',
        '5. status 只能是 active / deceased / departed / unknown。',
        '6. 若角色或设定与已有数据明显是同一对象，优先复用已有名字，不要创造近义重复条目。',
        '7. relationships.target 优先使用正文里明确出现的角色名，不要写模糊代称。',
        '8. worldEntries.content 只保留长期可复用信息，不要写纯情绪或临时台词。',
        '9. events.title 要简短稳定，适合作为事件索引标题。',
        `10. ${targetInstruction}`,
        `11. ${scopeLabel}`,
        '12. 单章抽取时请严格控制体量：characters 最多 8 条，worldEntries 最多 6 条，events 最多 4 条；没有明显新增信息的配角、宫女、太监、侍从不要写。',
        '13. 整本增量整理时，只输出相对于已有资料新增或需要修订的条目，不要把旧资料整批重抄一遍。',
        '14. 如果“历史抽取结果”里已经存在同一对象，优先沿用那个名字并在原条目上补充，不要重复创建近义条目。',
        '',
        `小说标题：${input.novelTitle}`,
        `小说简介：${cleanText(input.novelDescription) || '无'}`,
        `章节标题：${cleanText(input.chapterTitle) || (isBookScaleRun ? '整本增量整理' : '当前章节')}`,
        `剧情指导：${cleanText(input.plotDirective) || (isBookScaleRun ? '请基于以下待整理章节片段和已有资料做增量更新。' : '无')}`,
        '',
        `已有角色（已确认）：${JSON.stringify(characterContext, null, 2)}`,
        '',
        `已有世界书（已确认）：${JSON.stringify(worldContext, null, 2)}`,
        '',
        `已有事件（已确认）：${JSON.stringify(eventContext, null, 2)}`,
        '',
        `历史抽取角色（待合并或已抽取）：${JSON.stringify(extractedCharacterContext, null, 2)}`,
        '',
        `历史抽取世界书（待合并或已抽取）：${JSON.stringify(extractedWorldContext, null, 2)}`,
        '',
        `历史抽取事件（待合并或已抽取）：${JSON.stringify(extractedEventContext, null, 2)}`,
        '',
        '章节正文：',
        chapterContent || '无正文',
      ].join('\n'),
    },
  ]
}

/**
 * 层次化实体消歧
 *
 * 当多个候选匹配分数接近时（差距 ≤ 0.06），启用二级消歧因子：
 * - Narrative context score: 检查候选实体的描述是否提到同章节的其他实体
 * - Role classification: 基于描述长度和信息密度判断角色类型
 * - Temporal proximity: 检查时间线一致性
 */
export function disambiguateCloseMatches(
  matches: CloseMatch<CharacterRow | WorldEntryRow | NovelEventRow>[],
  context: DisambiguateContext,
): CloseMatch<CharacterRow | WorldEntryRow | NovelEventRow> {
  if (matches.length <= 1) {
    return matches[0]
  }

  const allCharacters = context.allExistingCharacters ?? []
  const chapterTitle = context.chapterTitle ?? ''

  // 计算每个候选的消歧加成
  const scoredMatches = matches.map((m) => {
    let bonus = 0

    // a. Narrative context score: 候选实体的描述提到同章节其他实体
    const matchEntity = m.match as CharacterRow
    if (matchEntity && 'description' in matchEntity && chapterTitle) {
      const desc = matchEntity.description ?? ''
      for (const char of allCharacters) {
        if (char.id !== matchEntity.id && desc.includes(char.name)) {
          bonus += 0.03
        }
      }
    }

    // b. Role classification: 基于描述长度和信息密度
    if (matchEntity && 'description' in matchEntity && 'personality' in matchEntity) {
      const role = classifyCharacterRole(matchEntity)
      // 候选匹配中角色类型一致性加分
      const sameRoleCount = matches.filter((other) => {
        if (other.match === m.match) return false
        const otherEntity = other.match as CharacterRow
        return otherEntity && 'description' in otherEntity && classifyCharacterRole(otherEntity) === role
      }).length
      if (sameRoleCount > 0) {
        bonus += 0.02 * sameRoleCount
      }
    }

    // c. Temporal proximity: 时间线一致性
    if (matchEntity && 'first_appear' in matchEntity && 'last_appear' in matchEntity) {
      const firstAppear = matchEntity.first_appear ?? ''
      const lastAppear = matchEntity.last_appear ?? ''
      if (chapterTitle && firstAppear && lastAppear) {
        // 如果章节标题与 first_appear 或 last_appear 匹配
        const chapterNorm = normalizeEntityKey(chapterTitle)
        const firstNorm = normalizeEntityKey(firstAppear)
        const lastNorm = normalizeEntityKey(lastAppear)
        if (chapterNorm === firstNorm || chapterNorm === lastNorm) {
          bonus += 0.04
        }
      }
    }

    return { ...m, score: m.score + bonus }
  })

  // 按调整后分数排序，返回最佳匹配
  scoredMatches.sort((a, b) => b.score - a.score)
  return scoredMatches[0]
}

/**
 * 角色类型分类
 * 基于描述长度和信息密度判断：主角 / 配角 / 龙套
 */
function classifyCharacterRole(entity: CharacterRow): 'protagonist' | 'supporting' | 'extra' {
  const descLen = (entity.description ?? '').length
  const personalityLen = (entity.personality ?? '').length
  const arcLen = (entity.arc_summary ?? '').length
  const totalLen = descLen + personalityLen + arcLen

  if (totalLen >= 200) return 'protagonist'
  if (totalLen >= 80) return 'supporting'
  return 'extra'
}

export function findMatchingCharacter(
  candidate: ExtractionCharacterCandidate,
  existingCharacters: CharacterRow[],
  context?: DisambiguateContext,
) {
  const candidateKeys = collectCharacterIdentityKeys([candidate.name, ...candidate.aliases])
  let bestMatch: CharacterRow | null = null
  let bestScore = 0
  let bestDiagnostic: MatchDiagnostic | null = null
  const closeMatches: CloseMatch<CharacterRow>[] = []

  for (const item of existingCharacters) {
    const existingKeys = collectCharacterIdentityKeys([item.name, ...item.aliases])
    const matchContext: ExtractionMatchContext | undefined = context
      ? {
          chapterTitle: context.chapterTitle,
          allExistingCharacters: context.allExistingCharacters,
          allExistingWorldEntries: context.allExistingWorldEntries,
          allExistingEvents: context.allExistingEvents,
        }
      : undefined
    const { score, factors } = scoreCharacterMatch(candidate, item, candidateKeys, existingKeys, matchContext)

    if (score > bestScore) {
      bestScore = score
      bestMatch = item
      bestDiagnostic = {
        score,
        threshold: SCORE_THRESHOLDS.character.normal,
        factors,
        matched: score >= SCORE_THRESHOLDS.character.normal,
      }
    }

    // 收集接近的匹配（差距 ≤ 0.06）
    if (score >= bestScore - 0.06) {
      closeMatches.push({ match: item, score, factors })
    }
  }

  // 有多个接近候选时启用消歧
  if (context && closeMatches.length > 1) {
    const filtered = closeMatches.filter((m) => m.match !== bestMatch)
    if (filtered.length > 0) {
      // 只对接近的候选项进行消歧
      const disambigMatches = [
        { match: bestMatch!, score: bestScore, factors: bestDiagnostic?.factors ?? {} },
        ...filtered,
      ]
      const best = disambiguateCloseMatches(disambigMatches, context)
      if (best.match !== bestMatch) {
        bestMatch = best.match as CharacterRow
        bestScore = best.score
        bestDiagnostic = {
          score: best.score,
          threshold: SCORE_THRESHOLDS.character.normal,
          factors: best.factors,
          matched: best.score >= SCORE_THRESHOLDS.character.normal,
        }
      }
    }
  }

  return bestScore >= SCORE_THRESHOLDS.character.normal ? bestMatch : null
}

export function findMatchingCharacterWithDiagnostic(
  candidate: ExtractionCharacterCandidate,
  existingCharacters: CharacterRow[],
  context?: DisambiguateContext,
): { match: CharacterRow | null; diagnostic: MatchDiagnostic | null } {
  const candidateKeys = collectCharacterIdentityKeys([candidate.name, ...candidate.aliases])
  let bestMatch: CharacterRow | null = null
  let bestScore = 0
  let bestDiagnostic: MatchDiagnostic | null = null
  const closeMatches: CloseMatch<CharacterRow>[] = []

  for (const item of existingCharacters) {
    const existingKeys = collectCharacterIdentityKeys([item.name, ...item.aliases])
    const matchContext: ExtractionMatchContext | undefined = context
      ? {
          chapterTitle: context.chapterTitle,
          allExistingCharacters: context.allExistingCharacters,
          allExistingWorldEntries: context.allExistingWorldEntries,
          allExistingEvents: context.allExistingEvents,
        }
      : undefined
    const { score, factors } = scoreCharacterMatch(candidate, item, candidateKeys, existingKeys, matchContext)

    if (score > bestScore) {
      bestScore = score
      bestMatch = item
      bestDiagnostic = {
        score,
        threshold: SCORE_THRESHOLDS.character.normal,
        factors,
        matched: score >= SCORE_THRESHOLDS.character.normal,
      }
    }

    if (score >= bestScore - 0.06) {
      closeMatches.push({ match: item, score, factors })
    }
  }

  if (context && closeMatches.length > 1 && bestMatch) {
    const filtered = closeMatches.filter((m) => m.match !== bestMatch)
    if (filtered.length > 0) {
      const disambigMatches = [
        { match: bestMatch, score: bestScore, factors: bestDiagnostic?.factors ?? {} },
        ...filtered,
      ]
      const best = disambiguateCloseMatches(disambigMatches, context)
      if (best.match !== bestMatch) {
        bestMatch = best.match as CharacterRow
        bestScore = best.score
        bestDiagnostic = {
          score: best.score,
          threshold: SCORE_THRESHOLDS.character.normal,
          factors: best.factors,
          matched: best.score >= SCORE_THRESHOLDS.character.normal,
        }
      }
    }
  }

  return { match: bestScore >= SCORE_THRESHOLDS.character.normal ? bestMatch : null, diagnostic: bestDiagnostic }
}

export function findMatchingWorldEntry(
  candidate: ExtractionWorldEntryCandidate,
  existingEntries: WorldEntryRow[],
  context?: DisambiguateContext,
) {
  const candidateKeys = collectNormalizedKeys([candidate.name, ...candidate.keywords])
  let bestMatch: WorldEntryRow | null = null
  let bestScore = 0
  const closeMatches: CloseMatch<WorldEntryRow>[] = []

  for (const item of existingEntries) {
    if (normalizeEntityKey(item.category) === 'event') {
      continue
    }

    const existingKeys = collectNormalizedKeys([item.name, ...item.keywords])
    const matchContext: ExtractionMatchContext | undefined = context
      ? {
          chapterTitle: context.chapterTitle,
          allExistingCharacters: context.allExistingCharacters,
          allExistingWorldEntries: context.allExistingWorldEntries,
          allExistingEvents: context.allExistingEvents,
        }
      : undefined
    const { score, factors } = scoreWorldEntryMatch(candidate, item, candidateKeys, existingKeys, matchContext)

    if (score > bestScore) {
      bestScore = score
      bestMatch = item
    }

    if (score >= bestScore - 0.06) {
      closeMatches.push({ match: item, score, factors })
    }
  }

  if (context && closeMatches.length > 1 && bestMatch) {
    const filtered = closeMatches.filter((m) => m.match !== bestMatch)
    if (filtered.length > 0) {
      const disambigMatches = [{ match: bestMatch, score: bestScore, factors: {} }, ...filtered]
      const best = disambiguateCloseMatches(disambigMatches, context)
      if (best.match !== bestMatch) {
        bestMatch = best.match as WorldEntryRow
        bestScore = best.score
      }
    }
  }

  return bestScore >= SCORE_THRESHOLDS.worldEntry.normal ? bestMatch : null
}

export function findMatchingWorldEntryWithDiagnostic(
  candidate: ExtractionWorldEntryCandidate,
  existingEntries: WorldEntryRow[],
  context?: DisambiguateContext,
): { match: WorldEntryRow | null; diagnostic: MatchDiagnostic | null } {
  const candidateKeys = collectNormalizedKeys([candidate.name, ...candidate.keywords])
  let bestMatch: WorldEntryRow | null = null
  let bestScore = 0
  let bestDiagnostic: MatchDiagnostic | null = null
  const closeMatches: CloseMatch<WorldEntryRow>[] = []

  for (const item of existingEntries) {
    if (normalizeEntityKey(item.category) === 'event') {
      continue
    }

    const existingKeys = collectNormalizedKeys([item.name, ...item.keywords])
    const matchContext: ExtractionMatchContext | undefined = context
      ? {
          chapterTitle: context.chapterTitle,
          allExistingCharacters: context.allExistingCharacters,
          allExistingWorldEntries: context.allExistingWorldEntries,
          allExistingEvents: context.allExistingEvents,
        }
      : undefined
    const { score, factors } = scoreWorldEntryMatch(candidate, item, candidateKeys, existingKeys, matchContext)

    if (score > bestScore) {
      bestScore = score
      bestMatch = item
      bestDiagnostic = {
        score,
        threshold: SCORE_THRESHOLDS.worldEntry.normal,
        factors,
        matched: score >= SCORE_THRESHOLDS.worldEntry.normal,
      }
    }

    if (score >= bestScore - 0.06) {
      closeMatches.push({ match: item, score, factors })
    }
  }

  if (context && closeMatches.length > 1 && bestMatch) {
    const filtered = closeMatches.filter((m) => m.match !== bestMatch)
    if (filtered.length > 0) {
      const disambigMatches = [
        { match: bestMatch, score: bestScore, factors: bestDiagnostic?.factors ?? {} },
        ...filtered,
      ]
      const best = disambiguateCloseMatches(disambigMatches, context)
      if (best.match !== bestMatch) {
        bestMatch = best.match as WorldEntryRow
        bestScore = best.score
        bestDiagnostic = {
          score: best.score,
          threshold: SCORE_THRESHOLDS.worldEntry.normal,
          factors: best.factors,
          matched: best.score >= SCORE_THRESHOLDS.worldEntry.normal,
        }
      }
    }
  }

  return { match: bestScore >= SCORE_THRESHOLDS.worldEntry.normal ? bestMatch : null, diagnostic: bestDiagnostic }
}

export function findMatchingEvent(
  candidate: ExtractionEventCandidate,
  existingEntries: NovelEventRow[],
  sourceChapter?: string,
  context?: DisambiguateContext,
) {
  const candidateKeys = collectNormalizedKeys([candidate.title, ...candidate.keywords])
  let bestMatch: NovelEventRow | null = null
  let bestScore = 0
  const closeMatches: CloseMatch<NovelEventRow>[] = []

  for (const item of existingEntries) {
    const existingKeys = collectNormalizedKeys([item.title, ...item.keywords])
    const matchContext: ExtractionMatchContext | undefined = context
      ? {
          chapterTitle: context.chapterTitle,
          allExistingCharacters: context.allExistingCharacters,
          allExistingWorldEntries: context.allExistingWorldEntries,
          allExistingEvents: context.allExistingEvents,
        }
      : undefined
    const { score, factors } = scoreEventMatch(candidate, item, candidateKeys, existingKeys, sourceChapter, matchContext)

    if (score > bestScore) {
      bestScore = score
      bestMatch = item
    }

    if (score >= bestScore - 0.06) {
      closeMatches.push({ match: item, score, factors })
    }
  }

  if (context && closeMatches.length > 1 && bestMatch) {
    const filtered = closeMatches.filter((m) => m.match !== bestMatch)
    if (filtered.length > 0) {
      const disambigMatches = [{ match: bestMatch, score: bestScore, factors: {} }, ...filtered]
      const best = disambiguateCloseMatches(disambigMatches, context)
      if (best.match !== bestMatch) {
        bestMatch = best.match as NovelEventRow
        bestScore = best.score
      }
    }
  }

  return bestScore >= SCORE_THRESHOLDS.event.normal ? bestMatch : null
}

export function findMatchingEventWithDiagnostic(
  candidate: ExtractionEventCandidate,
  existingEntries: NovelEventRow[],
  sourceChapter?: string,
  context?: DisambiguateContext,
): { match: NovelEventRow | null; diagnostic: MatchDiagnostic | null } {
  const candidateKeys = collectNormalizedKeys([candidate.title, ...candidate.keywords])
  let bestMatch: NovelEventRow | null = null
  let bestScore = 0
  let bestDiagnostic: MatchDiagnostic | null = null
  const closeMatches: CloseMatch<NovelEventRow>[] = []

  for (const item of existingEntries) {
    const existingKeys = collectNormalizedKeys([item.title, ...item.keywords])
    const matchContext: ExtractionMatchContext | undefined = context
      ? {
          chapterTitle: context.chapterTitle,
          allExistingCharacters: context.allExistingCharacters,
          allExistingWorldEntries: context.allExistingWorldEntries,
          allExistingEvents: context.allExistingEvents,
        }
      : undefined
    const { score, factors } = scoreEventMatch(candidate, item, candidateKeys, existingKeys, sourceChapter, matchContext)

    if (score > bestScore) {
      bestScore = score
      bestMatch = item
      bestDiagnostic = {
        score,
        threshold: SCORE_THRESHOLDS.event.normal,
        factors,
        matched: score >= SCORE_THRESHOLDS.event.normal,
      }
    }

    if (score >= bestScore - 0.06) {
      closeMatches.push({ match: item, score, factors })
    }
  }

  if (context && closeMatches.length > 1 && bestMatch) {
    const filtered = closeMatches.filter((m) => m.match !== bestMatch)
    if (filtered.length > 0) {
      const disambigMatches = [
        { match: bestMatch, score: bestScore, factors: bestDiagnostic?.factors ?? {} },
        ...filtered,
      ]
      const best = disambiguateCloseMatches(disambigMatches, context)
      if (best.match !== bestMatch) {
        bestMatch = best.match as NovelEventRow
        bestScore = best.score
        bestDiagnostic = {
          score: best.score,
          threshold: SCORE_THRESHOLDS.event.normal,
          factors: best.factors,
          matched: best.score >= SCORE_THRESHOLDS.event.normal,
        }
      }
    }
  }

  return { match: bestScore >= SCORE_THRESHOLDS.event.normal ? bestMatch : null, diagnostic: bestDiagnostic }
}

export function prepareCharacterChange(input: {
  candidate: ExtractionCharacterCandidate
  existing: CharacterRow | null
  sourceChapter?: string | null
}) {
  const { candidate, existing, sourceChapter } = input

  if (!existing) {
    return {
      entityType: 'character' as const,
      changeType: 'create' as const,
      entityId: null,
      proposedData: {
        ...candidate,
        ...(sourceChapter ? { sourceChapter } : {}),
      },
    }
  }

  const mergedAliases = uniqueCleanStrings([existing.name, ...existing.aliases, ...candidate.aliases]).filter(
    (alias) => normalizeEntityKey(alias) !== normalizeEntityKey(existing.name),
  )
  const mergedAliasList = isCharacterFieldLocked(existing, 'aliases') ? existing.aliases : mergedAliases
  const descriptionConflict = !isCharacterFieldLocked(existing, 'description') && hasMeaningfulValueConflict(existing.description, candidate.description)
  const personalityConflict = !isCharacterFieldLocked(existing, 'personality') && hasMeaningfulValueConflict(existing.personality, candidate.personality)
  const arcSummaryConflict = !isCharacterFieldLocked(existing, 'arcSummary') && hasMeaningfulValueConflict(existing.arc_summary, candidate.arcSummary)
  const mergedDescription = isCharacterFieldLocked(existing, 'description')
    ? existing.description
    : descriptionConflict
      ? existing.description
      : mergeTextField(existing.description, candidate.description)
  const mergedPersonality = isCharacterFieldLocked(existing, 'personality')
    ? existing.personality
    : personalityConflict
      ? existing.personality
      : mergeTextField(existing.personality, candidate.personality)
  const mergedRelationshipState = isCharacterFieldLocked(existing, 'relationships')
    ? { relationships: existing.relationships, conflicts: [] as ExtractionConflictDetail[] }
    : mergeCharacterRelationships(existing.relationships, candidate.relationships)
  const mergedRelationships = mergedRelationshipState.relationships
  const mergedArcSummary = isCharacterFieldLocked(existing, 'arcSummary')
    ? existing.arc_summary
    : arcSummaryConflict
      ? existing.arc_summary
      : mergeTextField(existing.arc_summary, candidate.arcSummary)
  const mergedFirstAppear = isCharacterFieldLocked(existing, 'firstAppear') ? existing.first_appear : existing.first_appear ?? candidate.firstAppear
  const mergedLastAppear = isCharacterFieldLocked(existing, 'lastAppear') ? existing.last_appear : candidate.lastAppear ?? existing.last_appear
  const statusConflict =
    !isCharacterFieldLocked(existing, 'status') &&
    existing.status !== 'unknown' &&
    candidate.status !== 'unknown' &&
    existing.status !== candidate.status
  const mergedStatus = isCharacterFieldLocked(existing, 'status')
    ? existing.status
    : existing.status === 'unknown'
      ? candidate.status
      : existing.status
  const firstAppearConflict =
    !isCharacterFieldLocked(existing, 'firstAppear') &&
    Boolean(existing.first_appear) &&
    Boolean(candidate.firstAppear) &&
    normalizeEntityKey(existing.first_appear ?? '') !== normalizeEntityKey(candidate.firstAppear ?? '')
  const conflicts: ExtractionConflictDetail[] = []

  const proposedData: Record<string, unknown> = {
    name: existing.name,
    aliases: mergedAliasList,
    description: mergedDescription,
    personality: mergedPersonality,
    relationships: mergedRelationships,
    arcSummary: mergedArcSummary,
    firstAppear: mergedFirstAppear,
    lastAppear: mergedLastAppear,
    status: statusConflict ? existing.status : mergedStatus,
    confidence: candidate.confidence,
    ...(sourceChapter ? { sourceChapter } : {}),
  }

  if (statusConflict) {
    conflicts.push({
      field: 'status',
      current: existing.status,
      suggested: candidate.status,
      reason: '角色状态发生冲突',
      severity: 'critical',
    })
  }

  if (firstAppearConflict) {
    conflicts.push({
      field: 'firstAppear',
      current: existing.first_appear,
      suggested: candidate.firstAppear,
      reason: '首次登场章节不一致',
      severity: 'warning',
    })
  }

  if (descriptionConflict) {
    conflicts.push({
      field: 'description',
      current: existing.description,
      suggested: candidate.description,
      reason: '角色描述差异较大，建议人工确认',
      severity: 'warning',
    })
  }

  if (personalityConflict) {
    conflicts.push({
      field: 'personality',
      current: existing.personality,
      suggested: candidate.personality,
      reason: '角色性格描述差异较大，建议人工确认',
      severity: 'warning',
    })
  }

  if (arcSummaryConflict) {
    conflicts.push({
      field: 'arcSummary',
      current: existing.arc_summary,
      suggested: candidate.arcSummary,
      reason: '角色弧光摘要差异较大，建议人工确认',
      severity: 'info',
    })
  }

  conflicts.push(...mergedRelationshipState.conflicts)

  if (conflicts.length > 0) {
    proposedData.conflicts = conflicts
  }

  const hasChanges =
    JSON.stringify(existing.aliases) !== JSON.stringify(mergedAliasList) ||
    existing.description !== mergedDescription ||
    existing.personality !== mergedPersonality ||
    JSON.stringify(existing.relationships) !== JSON.stringify(mergedRelationships) ||
    existing.arc_summary !== mergedArcSummary ||
    existing.first_appear !== mergedFirstAppear ||
    existing.last_appear !== mergedLastAppear ||
    firstAppearConflict ||
    existing.status !== mergedStatus ||
    conflicts.length > 0

  if (!hasChanges) {
    return null
  }

  return {
    entityType: 'character' as const,
    changeType: conflicts.length > 0 ? ('conflict' as const) : ('update' as const),
    entityId: existing.id,
    proposedData,
  }
}

export function prepareWorldEntryChange(input: {
  candidate: ExtractionWorldEntryCandidate
  existing: WorldEntryRow | null
  sourceChapter?: string | null
}) {
  const { candidate, existing, sourceChapter } = input

  if (!existing) {
    return {
      entityType: 'world_entry' as const,
      changeType: 'create' as const,
      entityId: null,
      proposedData: {
        ...candidate,
        ...(sourceChapter ? { sourceChapter } : {}),
      },
    }
  }

  const mergedKeywords = uniqueCleanStrings([existing.name, ...existing.keywords, ...candidate.keywords]).filter(
    (keyword) => normalizeEntityKey(keyword) !== normalizeEntityKey(existing.name),
  )
  const contentConflict = hasMeaningfulValueConflict(existing.content, candidate.content)
  const mergedContent = contentConflict ? existing.content : mergeTextField(existing.content, candidate.content)
  const categoryConflict =
    cleanText(existing.category) &&
    cleanText(candidate.category) &&
    !areWorldCategoriesCompatible(existing.category, candidate.category)
  const nameConflict = !isMinorCanonicalVariation(existing.name, candidate.name)
  const conflicts: ExtractionConflictDetail[] = []

  const proposedData: Record<string, unknown> = {
    category: categoryConflict ? existing.category : candidate.category || existing.category,
    name: existing.name,
    keywords: mergedKeywords,
    content: mergedContent,
    confidence: candidate.confidence,
    ...(sourceChapter ? { sourceChapter } : {}),
  }

  if (categoryConflict) {
    conflicts.push({
      field: 'category',
      current: existing.category,
      suggested: candidate.category,
      reason: '分类不一致',
      severity: 'critical',
    })
  }

  if (nameConflict) {
    conflicts.push({
      field: 'name',
      current: existing.name,
      suggested: candidate.name,
      reason: '候选名称与现有资料名称不一致',
      severity: 'warning',
    })
  }

  if (contentConflict) {
    conflicts.push({
      field: 'content',
      current: existing.content,
      suggested: candidate.content,
      reason: '内容差异较大，建议人工确认',
      severity: 'info',
    })
  }

  if (conflicts.length > 0) {
    proposedData.conflicts = conflicts
  }

  const hasChanges =
    JSON.stringify(existing.keywords) !== JSON.stringify(mergedKeywords) ||
    existing.content !== mergedContent ||
    conflicts.length > 0 ||
    existing.category !== (candidate.category || existing.category)

  if (!hasChanges) {
    return null
  }

  return {
    entityType: 'world_entry' as const,
    changeType: conflicts.length > 0 ? ('conflict' as const) : ('update' as const),
    entityId: existing.id,
    proposedData,
  }
}

export function prepareEventChange(input: {
  candidate: ExtractionEventCandidate
  existing: NovelEventRow | null
  sourceChapter?: string | null
}) {
  const candidateKeywords = uniqueCleanStrings([input.candidate.title, ...input.candidate.keywords])
  const { existing } = input

  if (!existing) {
    return {
      entityType: 'event' as const,
      changeType: 'create' as const,
      entityId: null,
      proposedData: {
        ...input.candidate,
        keywords: candidateKeywords,
        ...(input.sourceChapter ? { sourceChapter: input.sourceChapter } : {}),
      },
    }
  }

  const mergedKeywords = uniqueCleanStrings([existing.title, ...existing.keywords, ...candidateKeywords]).filter(
    (keyword) => normalizeEntityKey(keyword) !== normalizeEntityKey(existing.title),
  )
  const summaryConflict = hasMeaningfulValueConflict(existing.summary, input.candidate.summary)
  const mergedSummary = summaryConflict ? existing.summary : mergeTextField(existing.summary, input.candidate.summary)
  const titleConflict = !isMinorCanonicalVariation(existing.title, input.candidate.title)
  const sourceChapterConflict = Boolean(input.sourceChapter) && hasDifferentSourceChapter(existing.source_chapter, input.sourceChapter)
  const mergedSourceChapter = sourceChapterConflict ? existing.source_chapter : existing.source_chapter ?? input.sourceChapter
  const conflicts: ExtractionConflictDetail[] = []

  if (titleConflict) {
    conflicts.push({
      field: 'title',
      current: existing.title,
      suggested: input.candidate.title,
      reason: '事件标题与已有条目不一致',
    })
  }

  if (summaryConflict) {
    conflicts.push({
      field: 'summary',
      current: existing.summary,
      suggested: input.candidate.summary,
      reason: '事件摘要差异较大，建议人工确认',
    })
  }

  if (sourceChapterConflict) {
    conflicts.push({
      field: 'sourceChapter',
      current: existing.source_chapter,
      suggested: input.sourceChapter,
      reason: '事件来源章节不一致，可能是重复事件或标题复用',
    })
  }

  const proposedData: Record<string, unknown> = {
    title: existing.title,
    summary: mergedSummary,
    keywords: mergedKeywords,
    confidence: input.candidate.confidence,
    ...(mergedSourceChapter ? { sourceChapter: mergedSourceChapter } : {}),
  }

  if (conflicts.length > 0) {
    proposedData.conflicts = conflicts
  }

  const hasChanges =
    JSON.stringify(existing.keywords) !== JSON.stringify(mergedKeywords) ||
    existing.summary !== mergedSummary ||
    existing.source_chapter !== mergedSourceChapter ||
    conflicts.length > 0

  if (!hasChanges) {
    return null
  }

  return {
    entityType: 'event' as const,
    changeType: conflicts.length > 0 ? ('conflict' as const) : ('update' as const),
    entityId: existing.id,
    proposedData,
  }
}

export function toCharacterCreateInput(novelId: string, data: Record<string, unknown>) {
  const proposed = characterCandidateSchema.parse(data)
  return {
    novel_id: novelId,
    name: proposed.name,
    aliases: proposed.aliases,
    description: proposed.description,
    personality: proposed.personality,
    relationships: proposed.relationships,
    arc_summary: proposed.arcSummary,
    first_appear: proposed.firstAppear,
    last_appear: proposed.lastAppear,
    status: proposed.status,
    auto_extracted: true,
    is_confirmed: true,
  }
}

export function toCharacterUpdatePatch(data: Record<string, unknown>) {
  const proposed = characterCandidateSchema.parse(data)
  return {
    name: proposed.name,
    aliases: proposed.aliases,
    description: proposed.description,
    personality: proposed.personality,
    relationships: proposed.relationships,
    arc_summary: proposed.arcSummary,
    first_appear: proposed.firstAppear,
    last_appear: proposed.lastAppear,
    status: proposed.status,
    auto_extracted: true,
    is_confirmed: true,
  }
}

export function toLockedCharacterUpdatePatch(existing: CharacterRow, data: Record<string, unknown>) {
  const proposed = characterCandidateSchema.parse(data)
  return {
    name: isCharacterFieldLocked(existing, 'name') ? existing.name : proposed.name,
    aliases: isCharacterFieldLocked(existing, 'aliases') ? existing.aliases : proposed.aliases,
    description: isCharacterFieldLocked(existing, 'description') ? existing.description : proposed.description,
    personality: isCharacterFieldLocked(existing, 'personality') ? existing.personality : proposed.personality,
    relationships: isCharacterFieldLocked(existing, 'relationships') ? existing.relationships : proposed.relationships,
    arc_summary: isCharacterFieldLocked(existing, 'arcSummary') ? existing.arc_summary : proposed.arcSummary,
    first_appear: isCharacterFieldLocked(existing, 'firstAppear') ? existing.first_appear : proposed.firstAppear,
    last_appear: isCharacterFieldLocked(existing, 'lastAppear') ? existing.last_appear : proposed.lastAppear,
    status: isCharacterFieldLocked(existing, 'status') ? existing.status : proposed.status,
    auto_extracted: true,
    is_confirmed: true,
  }
}

export function toWorldEntryCreateInput(novelId: string, data: Record<string, unknown>) {
  const proposed = worldEntryProposalSchema.parse(data)

  return {
    novel_id: novelId,
    category: proposed.category,
    name: proposed.name,
    keywords: proposed.keywords,
    content: proposed.content,
    source_chapter: proposed.sourceChapter,
    auto_extracted: true,
    is_confirmed: true,
    confidence: proposed.confidence,
  }
}

export function toWorldEntryUpdatePatch(data: Record<string, unknown>) {
  const proposed = worldEntryProposalSchema.parse(data)

  return {
    category: proposed.category,
    name: proposed.name,
    keywords: proposed.keywords,
    content: proposed.content,
    source_chapter: proposed.sourceChapter,
    auto_extracted: true,
    is_confirmed: true,
    confidence: proposed.confidence,
  }
}

export function toEventCreateInput(novelId: string, data: Record<string, unknown>) {
  const proposed = eventCandidateSchema.parse(data)
  const keywords = uniqueCleanStrings([proposed.title, ...proposed.keywords])

  return {
    novel_id: novelId,
    title: proposed.title,
    keywords,
    summary: proposed.summary,
    source_chapter: cleanText(String(data.sourceChapter ?? '')) || null,
    auto_extracted: true,
    is_confirmed: true,
    confidence: proposed.confidence,
  }
}

export function toEventUpdatePatch(data: Record<string, unknown>) {
  const proposed = eventCandidateSchema.parse(data)
  const keywords = uniqueCleanStrings([proposed.title, ...proposed.keywords])

  return {
    title: proposed.title,
    keywords,
    summary: proposed.summary,
    source_chapter: cleanText(String(data.sourceChapter ?? '')) || null,
    auto_extracted: true,
    is_confirmed: true,
    confidence: proposed.confidence,
  }
}
