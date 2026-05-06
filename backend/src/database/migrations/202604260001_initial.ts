import type { Knex } from 'knex'

const TABLES = [
  'audit_logs',
  'usage_logs',
  'platform_apikeys',
  'extraction_changes',
  'extraction_jobs',
  'novel_characters',
  'novel_world_entries',
  'snapshots',
  'chapter_messages',
  'chapters',
  'novels',
  'presets',
  'refresh_sessions',
  'system_config',
  'users',
]

export async function up(knex: Knex): Promise<void> {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS "pgcrypto"')

  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.string('username', 50).notNullable().unique()
    table.text('password_hash').notNullable()
    table.enum('role', ['user', 'admin']).notNullable().defaultTo('user')
    table.text('own_api_key_encrypted').nullable()
    table.text('own_api_base').nullable()
    table.text('own_api_model').nullable()
    table.integer('daily_token_limit').notNullable().defaultTo(100_000)
    table.integer('daily_token_used').notNullable().defaultTo(0)
    table.enum('status', ['active', 'banned']).notNullable().defaultTo('active')
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
  })

  await knex.schema.createTable('refresh_sessions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE')
    table.text('refresh_token_hash').notNullable()
    table.timestamp('expires_at', { useTz: true }).notNullable()
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['user_id'])
    table.index(['expires_at'])
  })

  await knex.schema.createTable('presets', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE')
    table.text('name').notNullable()
    table.text('description').notNullable().defaultTo('')
    table.jsonb('raw_json').notNullable().defaultTo('{}')
    table.jsonb('parsed_config').notNullable().defaultTo('{}')
    table.jsonb('model_params').notNullable().defaultTo('{}')
    table.boolean('is_default').notNullable().defaultTo(false)
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['user_id'])
  })

  await knex.schema.createTable('novels', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE')
    table.text('title').notNullable()
    table.text('description').notNullable().defaultTo('')
    table.uuid('preset_id').nullable().references('id').inTable('presets').onDelete('SET NULL')
    table.integer('word_count_target').notNullable().defaultTo(5_000)
    table.enum('status', ['drafting', 'completed', 'archived']).notNullable().defaultTo('drafting')
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['user_id', 'status'])
  })

  await knex.schema.createTable('chapters', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('novel_id').notNullable().references('id').inTable('novels').onDelete('CASCADE')
    table.integer('order_index').notNullable()
    table.text('title').notNullable()
    table.text('content').notNullable().defaultTo('')
    table.text('plot_directive').notNullable().defaultTo('')
    table.integer('word_count').notNullable().defaultTo(0)
    table
      .enum('status', ['outline', 'generating', 'draft', 'polished', 'final'])
      .notNullable()
      .defaultTo('outline')
    table.jsonb('generation_log').nullable()
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.unique(['novel_id', 'order_index'])
    table.index(['novel_id', 'order_index'])
  })

  await knex.schema.createTable('chapter_messages', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('chapter_id').notNullable().references('id').inTable('chapters').onDelete('CASCADE')
    table.enum('role', ['user', 'assistant', 'system']).notNullable()
    table.text('content').notNullable()
    table.text('reasoning').nullable()
    table.integer('tokens_used').notNullable().defaultTo(0)
    table.integer('order_index').notNullable()
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['chapter_id', 'order_index'])
  })

  await knex.schema.createTable('snapshots', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('chapter_id').notNullable().references('id').inTable('chapters').onDelete('CASCADE')
    table.text('content').notNullable()
    table.enum('trigger_type', ['before_ai_edit', 'manual_save', 'auto_save']).notNullable()
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['chapter_id', 'created_at'])
  })

  await knex.schema.createTable('novel_world_entries', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('novel_id').notNullable().references('id').inTable('novels').onDelete('CASCADE')
    table.text('category').notNullable().defaultTo('world')
    table.text('name').notNullable()
    table.specificType('keywords', 'text[]').notNullable().defaultTo('{}')
    table.text('content').notNullable().defaultTo('')
    table.uuid('source_chapter').nullable().references('id').inTable('chapters').onDelete('SET NULL')
    table.boolean('auto_extracted').notNullable().defaultTo(false)
    table.float('confidence').notNullable().defaultTo(1)
    table.boolean('is_confirmed').notNullable().defaultTo(true)
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['novel_id'])
    table.index(['novel_id', 'is_confirmed'])
  })

  await knex.schema.createTable('novel_characters', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('novel_id').notNullable().references('id').inTable('novels').onDelete('CASCADE')
    table.text('name').notNullable()
    table.specificType('aliases', 'text[]').notNullable().defaultTo('{}')
    table.text('description').notNullable().defaultTo('')
    table.text('personality').notNullable().defaultTo('')
    table.jsonb('relationships').notNullable().defaultTo('[]')
    table.text('arc_summary').notNullable().defaultTo('')
    table.text('first_appear').nullable()
    table.text('last_appear').nullable()
    table.enum('status', ['active', 'deceased', 'departed', 'unknown']).notNullable().defaultTo('unknown')
    table.boolean('auto_extracted').notNullable().defaultTo(false)
    table.boolean('is_confirmed').notNullable().defaultTo(true)
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['novel_id'])
    table.index(['novel_id', 'is_confirmed'])
  })

  await knex.schema.createTable('extraction_jobs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('novel_id').notNullable().references('id').inTable('novels').onDelete('CASCADE')
    table.uuid('chapter_id').notNullable().references('id').inTable('chapters').onDelete('CASCADE')
    table.enum('status', ['queued', 'processing', 'completed', 'failed']).notNullable().defaultTo('queued')
    table.enum('trigger_type', ['auto_save', 'manual', 'generation_accept']).notNullable()
    table.jsonb('result').nullable()
    table.text('error_message').nullable()
    table.integer('tokens_used').notNullable().defaultTo(0)
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['novel_id', 'status'])
  })

  await knex.schema.createTable('extraction_changes', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('job_id').notNullable().references('id').inTable('extraction_jobs').onDelete('CASCADE')
    table.enum('entity_type', ['character', 'world_entry', 'event']).notNullable()
    table.enum('change_type', ['create', 'update', 'conflict']).notNullable()
    table.uuid('entity_id').nullable()
    table.jsonb('proposed_data').notNullable().defaultTo('{}')
    table
      .enum('status', ['pending', 'accepted', 'rejected', 'modified'])
      .notNullable()
      .defaultTo('pending')
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['job_id', 'status'])
  })

  await knex.schema.createTable('platform_apikeys', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.text('name').notNullable()
    table.text('api_key_encrypted').notNullable()
    table.text('api_base').notNullable()
    table.text('model_name').notNullable()
    table.integer('weight').notNullable().defaultTo(1)
    table.enum('status', ['active', 'disabled', 'error']).notNullable().defaultTo('active')
    table.integer('daily_calls').notNullable().defaultTo(0)
    table.integer('daily_tokens').notNullable().defaultTo(0)
    table.integer('total_tokens').notNullable().defaultTo(0)
    table.text('last_error').nullable()
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['status'])
  })

  await knex.schema.createTable('usage_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE')
    table.uuid('novel_id').nullable().references('id').inTable('novels').onDelete('SET NULL')
    table.uuid('chapter_id').nullable().references('id').inTable('chapters').onDelete('SET NULL')
    table
      .enum('action_type', [
        'generate_chapter',
        'continue_writing',
        'rewrite_selection',
        'expand_selection',
        'polish_selection',
        'chat_assist',
        'extraction',
      ])
      .notNullable()
    table.text('model').notNullable()
    table.integer('input_tokens').notNullable().defaultTo(0)
    table.integer('output_tokens').notNullable().defaultTo(0)
    table.integer('total_tokens').notNullable().defaultTo(0)
    table.enum('api_key_source', ['platform', 'user_own', 'mock']).notNullable()
    table.uuid('platform_key_id').nullable().references('id').inTable('platform_apikeys').onDelete('SET NULL')
    table.integer('duration_ms').notNullable().defaultTo(0)
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['user_id', 'created_at'])
  })

  await knex.schema.createTable('audit_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.uuid('operator_id').nullable().references('id').inTable('users').onDelete('SET NULL')
    table.text('action').notNullable()
    table.jsonb('detail').notNullable().defaultTo('{}')
    table.text('target_type').notNullable()
    table.uuid('target_id').nullable()
    table.text('ip_address').nullable()
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.index(['created_at'])
  })

  await knex.schema.createTable('system_config', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'))
    table.string('key', 100).notNullable().unique()
    table.jsonb('value').notNullable().defaultTo('{}')
    table.text('description').notNullable().defaultTo('')
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now())
  })
}

export async function down(knex: Knex): Promise<void> {
  for (const tableName of TABLES) {
    await knex.schema.dropTableIfExists(tableName)
  }
}
