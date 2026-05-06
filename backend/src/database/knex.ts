import path from 'node:path'
import { fileURLToPath } from 'node:url'

import knex, { type Knex } from 'knex'

import { appConfig } from '../config/env.js'

const dirname = path.dirname(fileURLToPath(import.meta.url))

function resolveRuntimePath(target: string) {
  return path.resolve(dirname, target)
}

let db: Knex | null = null

export function createDbClient() {
  return knex({
    client: 'pg',
    connection: appConfig.databaseUrl,
    pool: {
      min: 0,
      max: 10,
    },
    migrations: {
      directory: resolveRuntimePath('../../dist/database/migrations'),
      extension: 'js',
      loadExtensions: ['.js'],
    },
    seeds: {
      directory: resolveRuntimePath('../../dist/database/seeds'),
      extension: 'js',
      loadExtensions: ['.js'],
    },
  })
}

export function getDb() {
  if (!db) {
    db = createDbClient()
  }

  return db
}

export async function closeDb() {
  if (db) {
    await db.destroy()
    db = null
  }
}

export async function runMigrations() {
  const client = getDb()
  await client.migrate.latest()
}

export async function runSeeds() {
  const client = getDb()
  await client.seed.run()
}
