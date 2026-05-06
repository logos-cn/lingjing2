import type { Knex } from 'knex'

export async function up(knex: Knex) {
  await knex.schema.alterTable('users', (table) => {
    table.string('nickname', 30).nullable()
    table.text('avatar_url').nullable()
  })
}

export async function down(knex: Knex) {
  await knex.schema.alterTable('users', (table) => {
    table.dropColumn('nickname')
    table.dropColumn('avatar_url')
  })
}
