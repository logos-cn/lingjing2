import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('novel_characters', (table) => {
    table.jsonb('field_locks').notNullable().defaultTo('{}')
  })

  await knex('novel_characters').update({
    field_locks: knex.raw("coalesce(field_locks, '{}'::jsonb)"),
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('novel_characters', (table) => {
    table.dropColumn('field_locks')
  })
}
