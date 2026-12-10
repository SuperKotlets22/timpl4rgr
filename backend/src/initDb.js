const db = require('./db');

async function main() {
  try {
    console.log('[DB] Initializing PostgreSQL schema...');
    await db.initSchema();
    console.log('[DB] Schema initialized successfully.');
  } catch (err) {
    console.error('[DB] Failed to initialize schema:', err.message);
    process.exitCode = 1;
  } finally {
    await db.closePool();
  }
}

if (require.main === module) {
  main();
}

module.exports = main;
