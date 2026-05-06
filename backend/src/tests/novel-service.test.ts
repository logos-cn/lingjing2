import { beforeEach, describe, expect, it, vi } from 'vitest'

type Criteria = Record<string, unknown>
type InsertCall = { table: string; payload: Record<string, unknown> }
type DeleteCall = { table: string; criteria: Criteria }
type UpdateCall = { table: string; criteria: Criteria; values: Record<string, unknown> }

const { findNovelByIdForUserMock, dbState } = vi.hoisted(() => ({
  findNovelByIdForUserMock: vi.fn(),
  dbState: {
    inserts: [] as InsertCall[],
    deletes: [] as DeleteCall[],
    updates: [] as UpdateCall[],
  },
}))

vi.mock('../models/novel-model.js', () => ({
  createNovel: vi.fn(),
  deleteNovel: vi.fn(),
  findNovelByIdForUser: findNovelByIdForUserMock,
  listNovelsByUser: vi.fn(),
  updateNovel: vi.fn(),
}))

vi.mock('../database/knex.js', () => ({
  getDb: () => ({
    transaction: async <T>(callback: (trx: {
      (table: string): {
        insert: (payload: Record<string, unknown>) => Promise<unknown[]>
        where: (criteria: Criteria) => {
          delete: () => Promise<number>
          update: (values: Record<string, unknown>) => Promise<number>
        }
      }
      fn: { now: () => string }
    }) => Promise<T>) => {
      const trx = Object.assign(
        (table: string) => ({
          insert: async (payload: Record<string, unknown>) => {
            dbState.inserts.push({ table, payload })
            return []
          },
          where: (criteria: Criteria) => ({
            delete: async () => {
              dbState.deletes.push({ table, criteria })
              return 1
            },
            update: async (values: Record<string, unknown>) => {
              dbState.updates.push({ table, criteria, values })
              return 1
            },
          }),
        }),
        {
          fn: {
            now: () => '__now__',
          },
        },
      )

      return callback(trx)
    },
  }),
}))

import { novelService } from '../services/novel-service.js'

describe('novel service', () => {
  beforeEach(() => {
    findNovelByIdForUserMock.mockReset()
    findNovelByIdForUserMock.mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      user_id: 'user-1',
      title: '测试小说',
    })
    dbState.inserts.length = 0
    dbState.deletes.length = 0
    dbState.updates.length = 0
  })

  it('serializes character relationships as JSON when importing project data', async () => {
    const novelId = '11111111-1111-4111-8111-111111111111'

    const result = await novelService.importProjectData('user-1', novelId, {
      clearExisting: true,
      characters: [
        {
          name: '弘历',
          aliases: ['四阿哥'],
          relationships: [{ target: '如懿', relation: '宿敌', detail: '重点防范对象' }],
        },
      ],
    })

    const insertedCharacter = dbState.inserts.find((item) => item.table === 'novel_characters')?.payload

    expect(result.imported.characters).toBe(1)
    expect(insertedCharacter).toBeDefined()
    expect(insertedCharacter?.aliases).toEqual(['四阿哥'])
    expect(insertedCharacter?.relationships).toBe(
      JSON.stringify([{ target: '如懿', relation: '宿敌', detail: '重点防范对象' }]),
    )
  })
})
