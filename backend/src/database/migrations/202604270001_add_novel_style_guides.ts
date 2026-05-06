import type { Knex } from 'knex'

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('novels', (table) => {
    table.text('style_guide').notNullable().defaultTo('')
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('novels', (table) => {
    table.dropColumn('style_guide')
  })
}
