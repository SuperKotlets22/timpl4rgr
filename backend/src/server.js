const config = require('./config');
const app = require('./app');
const db = require('./db');
const { seedDatabase } = require('./seed');
const { logError } = require('./utils/audit');

async function start() {
  try {
    await db.initSchema();
    if (process.env.AUTO_SEED !== 'false') {
      const res = await seedDatabase();
      console.log(
        `[Startup] Database ready (${res.seededUsers} demo users ensured, ${res.seededIncidents} new incidents seeded).`
      );
    }

    const server = app.listen(config.port, config.host, () => {
      console.log(`[Server] SecOps API listening on http://${config.host}:${config.port}`);
      console.log(`[Server] Swagger UI available at http://${config.host}:${config.port}/docs`);
    });

    const shutdown = async (signal) => {
      console.log(`[Server] Received ${signal}, shutting down gracefully...`);
      server.close(async () => {
        await db.closePool();
        process.exit(0);
      });
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    logError('STARTUP_FAILED', err);
    console.error('[Startup] Failed to start server:', err.message);
    process.exit(1);
  }
}

start();
