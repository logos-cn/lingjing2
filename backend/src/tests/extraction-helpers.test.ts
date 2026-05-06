import { describe, expect, it } from 'vitest'

import {
  extractJsonPayload,
  findMatchingCharacter,
  findMatchingEvent,
  normalizeEntityKey,
  parseExtractionPayload,
  prepareCharacterChange,
  prepareEventChange,
  prepareWorldEntryChange,
  toLockedCharacterUpdatePatch,
} from '../services/extraction-helpers.js'

describe('extraction helpers', () => {
  it('parses JSON wrapped in markdown fences and snake_case keys', () => {
    const payload = parseExtractionPayload(`\`\`\`json
{
  "characters": [
    {
      "name": "林秋",
      "aliases": ["阿秋"],
      "arc_summary": "本章开始承担队伍指挥。",
      "first_appear": "第一章",
      "status": "active",
      "confidence": 0.82
    }
  ],
  "world_entries": [
    {
      "category": "location",
      "name": "北栈城",
      "keywords": ["北境", "城门"],
      "content": "边境贸易城。",
      "confidence": 0.76
    }
  ],
  "events": [
    {
      "title": "夜袭开始",
      "summary": "敌军在城外发动试探性夜袭。"
    }
  ]
}
\`\`\``)

    expect(payload.characters[0]?.arcSummary).toBe('本章开始承担队伍指挥。')
    expect(payload.characters[0]?.firstAppear).toBe('第一章')
    expect(payload.worldEntries[0]?.name).toBe('北栈城')
    expect(payload.events[0]?.title).toBe('夜袭开始')
  })

  it('detects character status conflicts when matching an existing entry', () => {
    const change = prepareCharacterChange({
      candidate: {
        name: '林秋',
        aliases: ['阿秋'],
        description: '',
        personality: '',
        relationships: [],
        arcSummary: '',
        firstAppear: null,
        lastAppear: null,
        status: 'deceased',
        confidence: 0.8,
      },
      existing: {
        id: 'c1',
        novel_id: 'n1',
        name: '林秋',
        aliases: [],
        description: '',
        personality: '',
        relationships: [],
        arc_summary: '',
        first_appear: '第一章',
        last_appear: null,
        status: 'active',
        extra_profile: {},
        field_locks: {},
        auto_extracted: false,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      sourceChapter: 'chapter-8',
    })

    expect(change?.changeType).toBe('conflict')
    expect(change?.entityId).toBe('c1')
    expect((change?.proposedData as { conflicts?: Array<Record<string, unknown>> }).conflicts).toEqual([
      {
        field: 'status',
        current: 'active',
        suggested: 'deceased',
        reason: '角色状态发生冲突',
        severity: 'critical',
      },
    ])
  })

  it('matches characters by alias and containment, not only exact canonical name', () => {
    const match = findMatchingCharacter(
      {
        name: '林秋队长',
        aliases: ['阿秋'],
        description: '',
        personality: '',
        relationships: [],
        arcSummary: '',
        firstAppear: null,
        lastAppear: null,
        status: 'active',
        confidence: 0.7,
      },
      [
        {
          id: 'c1',
          novel_id: 'n1',
          name: '林秋',
          aliases: ['林队', '阿秋'],
          description: '',
          personality: '',
          relationships: [],
          arc_summary: '',
          first_appear: null,
          last_appear: null,
          status: 'active',
          extra_profile: {},
          field_locks: {},
          auto_extracted: false,
          is_confirmed: true,
          created_at: new Date(),
          updated_at: new Date(),
        },
      ],
    )

    expect(match?.id).toBe('c1')
  })

  it('captures first appearance and relationship conflicts for characters', () => {
    const change = prepareCharacterChange({
      candidate: {
        name: '林秋',
        aliases: [],
        description: '',
        personality: '',
        relationships: [{ target: '沈砚', relation: '仇人', detail: '本章公开决裂' }],
        arcSummary: '',
        firstAppear: '第三章',
        lastAppear: '第八章',
        status: 'active',
        confidence: 0.76,
      },
      existing: {
        id: 'c1',
        novel_id: 'n1',
        name: '林秋',
        aliases: [],
        description: '',
        personality: '',
        relationships: [{ target: '沈砚', relation: '盟友', detail: '旧档案' }],
        arc_summary: '',
        first_appear: '第一章',
        last_appear: '第七章',
        status: 'active',
        extra_profile: {},
        field_locks: {},
        auto_extracted: false,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      sourceChapter: 'chapter-8',
    })

    expect(change?.changeType).toBe('conflict')
    expect((change?.proposedData as { conflicts?: Array<Record<string, unknown>> }).conflicts).toEqual([
      {
        field: 'firstAppear',
        current: '第一章',
        suggested: '第三章',
        reason: '首次登场章节不一致',
        severity: 'warning',
      },
      {
        field: 'relationships.沈砚',
        current: { target: '沈砚', relation: '盟友', detail: '旧档案' },
        suggested: { target: '沈砚', relation: '仇人', detail: '本章公开决裂' },
        reason: '同一目标角色的关系指向不一致',
      },
    ])
    expect((change?.proposedData as { relationships?: Array<Record<string, unknown>> }).relationships).toEqual([
      { target: '沈砚', relation: '盟友', detail: '旧档案' },
    ])
  })

  it('skips locked character fields when building extraction suggestions', () => {
    const change = prepareCharacterChange({
      candidate: {
        name: '林秋',
        aliases: ['阿秋', '队长'],
        description: '新描述',
        personality: '更冷静',
        relationships: [],
        arcSummary: '',
        firstAppear: null,
        lastAppear: null,
        status: 'deceased',
        confidence: 0.8,
      },
      existing: {
        id: 'c1',
        novel_id: 'n1',
        name: '林秋',
        aliases: ['阿秋'],
        description: '旧描述',
        personality: '旧性格',
        relationships: [],
        arc_summary: '',
        first_appear: null,
        last_appear: null,
        status: 'active',
        extra_profile: {},
        field_locks: {
          aliases: true,
          description: true,
          personality: true,
          status: true,
        },
        auto_extracted: false,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      sourceChapter: 'chapter-8',
    })

    expect(change).toBeNull()
  })

  it('preserves locked character fields when applying accepted changes', () => {
    const patch = toLockedCharacterUpdatePatch(
      {
        id: 'c1',
        novel_id: 'n1',
        name: '林秋',
        aliases: ['阿秋'],
        description: '旧描述',
        personality: '旧性格',
        relationships: [],
        arc_summary: '',
        first_appear: null,
        last_appear: null,
        status: 'active',
        extra_profile: {},
        field_locks: {
          description: true,
          status: true,
        },
        auto_extracted: false,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      {
        name: '林秋',
        aliases: ['阿秋', '队长'],
        description: '新描述',
        personality: '新性格',
        relationships: [],
        arcSummary: '',
        firstAppear: null,
        lastAppear: null,
        status: 'deceased',
        confidence: 0.8,
      },
    )

    expect(patch.description).toBe('旧描述')
    expect(patch.status).toBe('active')
    expect(patch.personality).toBe('新性格')
  })

  it('merges world entry content and keywords into an update suggestion', () => {
    const change = prepareWorldEntryChange({
      candidate: {
        category: 'location',
        name: '北栈城',
        keywords: ['北境', '关隘'],
        content: '也是军需物资的中转站。',
        confidence: 0.74,
      },
      existing: {
        id: 'w1',
        novel_id: 'n1',
        category: 'location',
        name: '北栈城',
        keywords: ['北境'],
        content: '边境贸易城。',
        source_chapter: null,
        auto_extracted: false,
        confidence: 1,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      sourceChapter: 'chapter-6',
    })

    expect(change?.changeType).toBe('update')
    expect(change?.proposedData.keywords).toEqual(['北境', '关隘'])
    expect(change?.proposedData.content).toContain('边境贸易城。')
    expect(change?.proposedData.content).toContain('军需物资的中转站')
  })

  it('marks world entry category and canonical name drift as conflicts', () => {
    const change = prepareWorldEntryChange({
      candidate: {
        category: 'faction',
        name: '北栈军',
        keywords: ['北栈城', '边军'],
        content: '负责边城守备。',
        confidence: 0.74,
      },
      existing: {
        id: 'w1',
        novel_id: 'n1',
        category: 'location',
        name: '北栈城',
        keywords: ['北境'],
        content: '边境贸易城。',
        source_chapter: null,
        auto_extracted: false,
        confidence: 1,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      sourceChapter: 'chapter-6',
    })

    expect(change?.changeType).toBe('conflict')
    expect((change?.proposedData as { conflicts?: Array<Record<string, unknown>> }).conflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'category',
          current: 'location',
          suggested: 'faction',
        }),
        expect.objectContaining({
          field: 'name',
          current: '北栈城',
          suggested: '北栈军',
        }),
      ]),
    )
  })

  it('treats close world entry naming variants as the same entry without forcing a manual conflict', () => {
    const change = prepareWorldEntryChange({
      candidate: {
        category: 'location',
        name: '北栈主城',
        keywords: ['北境', '边关主城'],
        content: '北境边关的主城，也是军需调度中心。',
        confidence: 0.78,
      },
      existing: {
        id: 'w1',
        novel_id: 'n1',
        category: 'location',
        name: '北栈城',
        keywords: ['北境'],
        content: '北境边关重镇。',
        source_chapter: null,
        auto_extracted: false,
        confidence: 1,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      sourceChapter: 'chapter-6',
    })

    expect(change?.changeType).toBe('update')
    expect((change?.proposedData as { name?: string }).name).toBe('北栈城')
    expect((change?.proposedData as { conflicts?: Array<Record<string, unknown>> }).conflicts).toBeUndefined()
  })

  it('keeps current world entry content untouched when the suggested content is materially conflicting', () => {
    const change = prepareWorldEntryChange({
      candidate: {
        category: 'location',
        name: '北栈城',
        keywords: ['北境'],
        content: '这是一个隐居药师组织的地下据点。',
        confidence: 0.78,
      },
      existing: {
        id: 'w1',
        novel_id: 'n1',
        category: 'location',
        name: '北栈城',
        keywords: ['北境'],
        content: '北境边关重镇。',
        source_chapter: null,
        auto_extracted: false,
        confidence: 1,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      sourceChapter: 'chapter-6',
    })

    expect(change?.changeType).toBe('conflict')
    expect((change?.proposedData as { content?: string }).content).toBe('北境边关重镇。')
  })

  it('matches existing event entries and produces update-style event changes', () => {
    const existingEvent = {
      id: 'e1',
      novel_id: 'n1',
      title: '北栈城夜袭',
      keywords: ['夜袭', '北栈城'],
      summary: '敌军夜间突袭北栈城外防线。',
      source_chapter: 'chapter-10',
      auto_extracted: true,
      confidence: 0.72,
      is_confirmed: true,
      created_at: new Date(),
      updated_at: new Date(),
    }
    const matched = findMatchingEvent(
      {
        title: '北栈夜袭',
        summary: '敌军夜间突袭北栈城外防线，守军被迫收缩。',
        keywords: ['北栈城', '夜袭'],
        confidence: 0.81,
      },
      [existingEvent],
      'chapter-10',
    )

    expect(matched?.id).toBe('e1')

    const change = prepareEventChange({
      candidate: {
        title: '北栈夜袭',
        summary: '敌军夜间突袭北栈城外防线，守军被迫收缩。',
        keywords: ['北栈城', '夜袭'],
        confidence: 0.81,
      },
      existing: existingEvent,
      sourceChapter: 'chapter-10',
    })

    expect(change?.entityId).toBe('e1')
    expect(change?.changeType).toBe('update')
    expect((change?.proposedData as { title?: string }).title).toBe('北栈城夜袭')
    expect((change?.proposedData as { conflicts?: Array<Record<string, unknown>> }).conflicts).toBeUndefined()
  })

  it('matches existing events by same chapter and summary similarity even when the title drifts', () => {
    const existingEvent = {
      id: 'e1',
      novel_id: 'n1',
      title: '北栈城夜袭',
      keywords: ['夜袭', '北栈城'],
      summary: '敌军夜间突袭北栈城外防线，守军被迫收缩回城。',
      source_chapter: 'chapter-10',
      auto_extracted: true,
      confidence: 0.72,
      is_confirmed: true,
      created_at: new Date(),
      updated_at: new Date(),
    }

    const matched = findMatchingEvent(
      {
        title: '城外突击',
        summary: '敌军深夜突袭北栈城外防线，守军被迫收缩回城整队。',
        keywords: ['守军', '回城'],
        confidence: 0.79,
      },
      [existingEvent],
      'chapter-10',
    )

    expect(matched?.id).toBe('e1')
  })

  it('does not merge same-titled events across different chapters when the summaries diverge', () => {
    const existingEvent = {
      id: 'e1',
      novel_id: 'n1',
      title: '夜袭开始',
      keywords: ['夜袭', '突袭'],
      summary: '敌军在北城门外发动突袭，守军仓促迎战。',
      source_chapter: 'chapter-10',
      auto_extracted: true,
      confidence: 0.72,
      is_confirmed: true,
      created_at: new Date(),
      updated_at: new Date(),
    }

    const matched = findMatchingEvent(
      {
        title: '夜袭开始',
        summary: '王都祭典在黎明时分正式开始，百官入场。',
        keywords: ['祭典', '王都'],
        confidence: 0.79,
      },
      [existingEvent],
      'chapter-11',
    )

    expect(matched).toBeNull()
  })

  it('marks event source chapter drift as a conflict during merge', () => {
    const change = prepareEventChange({
      candidate: {
        title: '北栈城夜袭',
        summary: '敌军夜袭北栈城外防线，守军被迫回撤整队。',
        keywords: ['北栈城', '夜袭'],
        confidence: 0.84,
      },
      existing: {
        id: 'e1',
        novel_id: 'n1',
        title: '北栈城夜袭',
        keywords: ['北栈城', '夜袭'],
        summary: '敌军夜袭北栈城外防线。',
        source_chapter: 'chapter-10',
        auto_extracted: true,
        confidence: 0.72,
        is_confirmed: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
      sourceChapter: 'chapter-11',
    })

    expect(change?.changeType).toBe('conflict')
    expect((change?.proposedData as { sourceChapter?: string }).sourceChapter).toBe('chapter-10')
    expect((change?.proposedData as { conflicts?: Array<Record<string, unknown>> }).conflicts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'sourceChapter',
          current: 'chapter-10',
          suggested: 'chapter-11',
        }),
      ]),
    )
  })

  it('normalizes entity keys and can extract embedded JSON objects', () => {
    const parsed = extractJsonPayload('模型输出：{"characters":[],"worldEntries":[],"events":[]}')

    expect(parsed).toEqual({
      characters: [],
      worldEntries: [],
      events: [],
    })
    expect(normalizeEntityKey(' 林秋·队长 ')).toBe('林秋队长')
  })
})
