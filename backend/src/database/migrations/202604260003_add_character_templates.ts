import type { Knex } from 'knex'

const DEFAULT_CHARACTER_TEMPLATE = JSON.stringify([
  { key: 'name', label: '姓名', kind: 'single_line', builtIn: true },
  { key: 'aliases', label: '别名', kind: 'single_line', builtIn: true },
  { key: 'description', label: '人物描述', kind: 'multi_line', builtIn: true },
  { key: 'personality', label: '性格', kind: 'single_line', builtIn: true },
  { key: 'status', label: '状态', kind: 'single_line', builtIn: true },
])

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('novels', (table) => {
    table.jsonb('character_template').notNullable().defaultTo(DEFAULT_CHARACTER_TEMPLATE)
  })

  await knex.schema.alterTable('novel_characters', (table) => {
    table.jsonb('extra_profile').notNullable().defaultTo('{}')
  })

  await knex('novels').update({
    character_template: knex.raw("coalesce(character_template, ?::jsonb)", [DEFAULT_CHARACTER_TEMPLATE]),
  })

  await knex('novel_characters').update({
    extra_profile: knex.raw("coalesce(extra_profile, '{}'::jsonb)"),
  })
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('novel_characters', (table) => {
    table.dropColumn('extra_profile')
  })

  await knex.schema.alterTable('novels', (table) => {
    table.dropColumn('character_template')
  })
}
