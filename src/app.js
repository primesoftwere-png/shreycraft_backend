import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { env as defaultEnv } from './config/env.js';
import { createRequireAdmin } from './middleware/auth.js';
import { createCorsMiddleware } from './middleware/cors.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { createSecurityMiddleware } from './middleware/security.js';
import { createAuthRouter } from './routes/auth.js';
import { createHealthRouter } from './routes/health.js';
import { createInquiriesRouter } from './routes/inquiries.js';
import { createPortfolioRouter } from './routes/portfolio.js';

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
