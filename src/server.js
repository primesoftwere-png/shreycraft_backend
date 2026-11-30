import { createApp } from './app.js';
import { env } from './config/env.js';
import { initDatabase } from './db/index.js';
import { createMailer } from './services/mailer.js';
import { ensureSeededAdmin, seedProjects } from './services/seeder.js';

async function startServer() {
  if (env.IS_PROD && !env.AUTH_SECRET_CONFIGURED) {
    console.warn(
      'WARNING: AUTH_SECRET is not set in production. Sessions will invalidate across restarts.'
    );
  }

  const db = await initDatabase(env);
  await ensureSeededAdmin(db, env);
  const projectSeed = await seedProjects(db);
  if (!projectSeed.skipped) {
    console.log(`Seeded ${projectSeed.projects.length} portfolio projects [db: ${db.engine}]`);
  }

  const mailer = createMailer(env);
  const app = createApp({ db, config: env, mailer });

  const server = app.listen(env.PORT, env.HOST, () => {
    const hostDisplay = env.HOST === '0.0.0.0' ? 'localhost' : env.HOST;
    const dbInfo = db.dbPath ? `${db.engine} (${db.dbPath})` : db.engine;
    console.log(
      `SHREYCRAFT backend listening on http://${hostDisplay}:${env.PORT} [env: ${env.NODE_ENV}, db: ${dbInfo}, smtp: ${mailer.enabled ? 'on' : 'off'}]`
    );
  });

  server.on('error', async (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${env.PORT} is already in use. Stop the conflicting process or change PORT in .env.`);
    } else {
      console.error('HTTP server error:', err);
    }
    await mailer.close();
    await db.close();
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await mailer.close();
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('Failed to start SHREYCRAFT backend server:', err);
  process.exit(1);
});
