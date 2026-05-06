import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('novel_events', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('novel_id').notNullable().references('id').inTable('novels').onDelete('CASCADE')
    table.text('title').notNullable()
    table.specificType('keywords', 'text[]').notNullable().defaultTo('{}')
    table.text('summary').notNullable().defaultTo('')
    table.uuid('source_chapter').nullable().references('id').inTable('chapters').onDelete('SET NULL')
    table.boolean('auto_extracted').notNullable().defaultTo(false)
    table.float('confidence').notNullable().defaultTo(1)
    table.boolean('is_confirmed').notNullable().defaultTo(true)
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['novel_id'])
    table.index(['novel_id', 'is_confirmed'])
  })

  await knex.raw(`
    INSERT INTO novel_events (
      id,
      novel_id,
      title,
      keywords,
      summary,
      source_chapter,
      auto_extracted,
      confidence,
      is_confirmed,
      created_at,
      updated_at
    )
    SELECT
      id,
      novel_id,
      name,
      keywords,
      content,
      source_chapter,
      auto_extracted,
      confidence,
      is_confirmed,
      created_at,
      updated_at
    FROM novel_world_entries
    WHERE lower(category) = 'event'
  `)

  await knex('novel_world_entries')
    .whereRaw('lower(category) = ?', ['event'])
    .delete()
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    INSERT INTO novel_world_entries (
      id,
      novel_id,
      category,
      name,
      keywords,
      content,
      source_chapter,
      auto_extracted,
      confidence,
      is_confirmed,
      created_at,
      updated_at
    )
    SELECT
      id,
      novel_id,
      'event',
      title,
      keywords,
      summary,
      source_chapter,
      auto_extracted,
      confidence,
      is_confirmed,
      created_at,
      updated_at
    FROM novel_events
    WHERE NOT EXISTS (
      SELECT 1
      FROM novel_world_entries
      WHERE novel_world_entries.id = novel_events.id
    )
  `)

  await knex.schema.dropTableIfExists('novel_events')
}
