import { closeDb, runMigrations, runSeeds } from './knex.js'

const command = process.argv[2]

try {
  if (command === 'migrate') {
    await runMigrations()
    console.log('Migrations completed.')
  } else if (command === 'seed') {
    await runSeeds()
    console.log('Seeds completed.')
  } else {
    console.error('Usage: tsx src/database/runner.ts <migrate|seed>')
    process.exitCode = 1
  }
} finally {
  await closeDb()
}
