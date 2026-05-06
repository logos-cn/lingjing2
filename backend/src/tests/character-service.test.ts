import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  createCharacterMock,
  deleteCharacterMock,
  findCharacterByIdMock,
  findNovelByIdForUserMock,
  listCharactersByNovelMock,
  updateCharacterMock,
} = vi.hoisted(() => ({
  createCharacterMock: vi.fn(),
  deleteCharacterMock: vi.fn(),
  findCharacterByIdMock: vi.fn(),
  findNovelByIdForUserMock: vi.fn(),
  listCharactersByNovelMock: vi.fn(),
  updateCharacterMock: vi.fn(),
}))

vi.mock('../models/library-model.js', () => ({
  createCharacter: createCharacterMock,
  deleteCharacter: deleteCharacterMock,
  findCharacterById: findCharacterByIdMock,
  listCharactersByNovel: listCharactersByNovelMock,
  updateCharacter: updateCharacterMock,
}))

vi.mock('../models/novel-model.js', () => ({
  findNovelByIdForUser: findNovelByIdForUserMock,
}))

import { characterService } from '../services/character-service.js'

function buildCharacterRow(overrides: Record<string, unknown> = {}) {
  return {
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
    extra_profile: {
      motto: '旧口头禅',
    },
    field_locks: {
      status: true,
      motto: true,
    },
    auto_extracted: false,
    is_confirmed: true,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  }
}

describe('character service', () => {
  beforeEach(() => {
    createCharacterMock.mockReset()
    deleteCharacterMock.mockReset()
    findCharacterByIdMock.mockReset()
    findNovelByIdForUserMock.mockReset()
    listCharactersByNovelMock.mockReset()
    updateCharacterMock.mockReset()

    findNovelByIdForUserMock.mockResolvedValue({
      id: 'n1',
      user_id: 'user-1',
      title: '测试小说',
      character_template: [
        { key: 'name', label: '姓名', kind: 'single_line', builtIn: true },
        { key: 'aliases', label: '别名', kind: 'single_line', builtIn: true },
        { key: 'description', label: '人物描述', kind: 'multi_line', builtIn: true },
        { key: 'personality', label: '性格', kind: 'single_line', builtIn: true },
        { key: 'status', label: '状态', kind: 'single_line', builtIn: true },
        { key: 'motto', label: '口头禅', kind: 'single_line', builtIn: false },
      ],
    })
  })

  it('preserves locked fields during updates', async () => {
    findCharacterByIdMock.mockResolvedValue(buildCharacterRow())
    updateCharacterMock.mockImplementation(async (_characterId: string, patch: Record<string, unknown>) =>
      buildCharacterRow({
        ...patch,
        extra_profile: patch.extra_profile,
        field_locks: patch.field_locks ?? { status: true, motto: true },
      }),
    )

    await characterService.update('user-1', 'n1', 'c1', {
      status: 'deceased',
      extraProfile: {
        motto: '新口头禅',
      },
    })

    expect(updateCharacterMock).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({
        status: 'active',
        extra_profile: {
          motto: '旧口头禅',
        },
      }),
    )
  })

  it('allows updating a field in the same request after unlocking it', async () => {
    findCharacterByIdMock.mockResolvedValue(buildCharacterRow())
    updateCharacterMock.mockImplementation(async (_characterId: string, patch: Record<string, unknown>) =>
      buildCharacterRow({
        ...patch,
        extra_profile: patch.extra_profile,
        field_locks: patch.field_locks ?? {},
      }),
    )

    await characterService.update('user-1', 'n1', 'c1', {
      status: 'deceased',
      fieldLocks: {
        status: false,
      },
    })

    expect(updateCharacterMock).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({
        status: 'deceased',
        field_locks: {
          motto: true,
        },
      }),
    )
  })
})
