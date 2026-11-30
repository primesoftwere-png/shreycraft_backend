import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { env as defaultEnv, loadEnv } from './config/env.js';
import { initDatabase } from './db/index.js';
import { createRequireAdmin } from './middleware/auth.js';
import { createCorsMiddleware } from './middleware/cors.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { createSecurityMiddleware } from './middleware/security.js';
import { createAuthRouter } from './routes/auth.js';
import { createHealthRouter } from './routes/health.js';
import { createInquiriesRouter } from './routes/inquiries.js';
import { createPortfolioRouter } from './routes/portfolio.js';
import { createMailer } from './services/mailer.js';
import { ensureSeededAdmin, seedProjects } from './services/seeder.js';

/**
 * Builds the configured Express application for the SHREYCRAFT portfolio backend.
 */
export function createApp({ db, config = defaultEnv, mailer = null } = {}) {
  if (!db) {
    throw new Error('createApp requires an initialized database adapter.');
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);

  app.use(createSecurityMiddleware(config));
  app.use(createCorsMiddleware(config.CORS_ORIGINS));
  app.use(express.json({ limit: '64kb' }));

  const requireAdmin = createRequireAdmin(db, config);

  const distIndexAtRoot = config.FRONTEND_DIST_DIR
    ? path.join(config.FRONTEND_DIST_DIR, 'index.html')
    : '';
  const hasFrontendDist = Boolean(distIndexAtRoot && fs.existsSync(distIndexAtRoot));

  if (!hasFrontendDist) {
    app.get('/', (_req, res) => {
      res.json({
        service: 'SHREYCRAFT Portfolio Backend API',
        status: 'running',
        domain: 'shreycraft.online',
        database: db.engine,
        endpoints: {
          health: '/api/health',
          portfolio: '/api/portfolio',
          projects: '/api/projects',
          authMe: '/api/auth/me',
          login: '/api/auth/login',
          logout: '/api/auth/logout',
          changePassword: '/api/auth/change-password',
          inquiries: '/api/inquiries',
          inquiryStats: '/api/inquiries/stats',
          inquiryExport: '/api/inquiries/export',
        },
      });
    });
  }

  app.use('/api', createHealthRouter({ db }));
  app.use('/api', createPortfolioRouter({ db, config, requireAdmin }));
  app.use('/api/auth', createAuthRouter({ db, config, requireAdmin }));
  app.use('/api/inquiries', createInquiriesRouter({ db, mailer, requireAdmin }));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const distIndexPath = config.FRONTEND_DIST_DIR
    ? path.join(config.FRONTEND_DIST_DIR, 'index.html')
    : '';
  if (distIndexPath && fs.existsSync(distIndexPath)) {
    app.use(express.static(config.FRONTEND_DIST_DIR));
    app.use((req, res, next) => {
      if (req.method !== 'GET') return next();
      if (req.path === '/admin' || req.path.startsWith('/admin/')) {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      }
      return res.sendFile(distIndexPath);
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found.' });
  });

  app.use(createErrorHandler(config));

  return app;
}

/**
 * Initializes the database, runs idempotent seeding, and constructs the Express runtime.
 */
export async function initializeBackend(config = defaultEnv) {
  if (config.IS_PROD && !config.AUTH_SECRET_CONFIGURED) {
    console.warn(
      'WARNING: AUTH_SECRET is not set in production. Sessions will invalidate across restarts.'
    );
  }
  if (process.env.VERCEL && !config.MONGODB_URI) {
    console.warn(
      'WARNING: MONGODB_URI is not set on Vercel. Using ephemeral /tmp SQLite storage.'
    );
  }

  const db = await initDatabase(config);
  await ensureSeededAdmin(db, config);
  const projectSeed = await seedProjects(db);
  if (!projectSeed.skipped) {
    console.log(`Seeded ${projectSeed.projects.length} portfolio projects [db: ${db.engine}]`);
  }

  const mailer = createMailer(config);
  const app = createApp({ db, config, mailer });

  return { app, db, mailer, config };
}

/**
 * Creates a lazily initialized Express instance suitable for Vercel serverless invocations.
 */
export function createServerlessApp(getConfig = () => loadEnv()) {
  const lazyApp = express();
  lazyApp.disable('x-powered-by');

  let runtimePromise = null;

  async function getRuntime() {
    if (!runtimePromise) {
      runtimePromise = initializeBackend(getConfig()).catch((err) => {
        runtimePromise = null;
        throw err;
      });
    }
    return runtimePromise;
  }

  lazyApp.use(async (req, res, next) => {
    try {
      const { app } = await getRuntime();
      return app(req, res, next);
    } catch (err) {
      return next(err);
    }
  });

  lazyApp.use((err, _req, res, _next) => {
    console.error('Serverless runtime error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  lazyApp.closeRuntime = async () => {
    if (!runtimePromise) return;
    const { mailer, db } = await runtimePromise;
    runtimePromise = null;
    await mailer.close();
    await db.close();
  };

  return lazyApp;
}

export default createServerlessApp();
