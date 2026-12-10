const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const config = require('./config');

let pool = null;

function createPool() {
  if (process.env.NODE_ENV === 'test' && process.env.TEST_USE_PG_MEM === 'true') {
    const { newDb } = require('pg-mem');
    const memDb = newDb({
      autoCreateForeignKeyIndices: true,
      noAstCoverageCheck: true,
    });
    const adapter = memDb.adapters.createPg();
    const MemPool = adapter.Pool;
    return new MemPool();
  }

  return new Pool({
    connectionString: config.databaseUrl,
    max: 10, // Optimized for 1 GB RAM Ubuntu server
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  });
}

function getPool() {
  if (!pool) {
    pool = createPool();
  }
  return pool;
}

function setPool(customPool) {
  pool = customPool;
}

async function query(text, params = []) {
  return getPool().query(text, params);
}

async function initSchema() {
  const schemaPath = path.resolve(__dirname, '../db/schema.sql');
  const rawSql = fs.readFileSync(schemaPath, 'utf8');
  const sqlWithoutComments = rawSql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

  // Execute statements individually for compatibility with both real PostgreSQL and pg-mem
  const statements = sqlWithoutComments
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    await query(stmt);
  }
}

async function closePool() {
  if (pool && typeof pool.end === 'function') {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  getPool,
  setPool,
  query,
  initSchema,
  closePool,
};
