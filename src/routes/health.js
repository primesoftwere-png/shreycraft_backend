import { Router } from 'express';

/**
 * Creates health check routes verifying database connectivity.
 */
export function createHealthRouter({ db }) {
  const router = Router();

  router.get('/health', async (_req, res) => {
    try {
      const healthy = await db.ping();
      const status = healthy ? 200 : 503;
      return res.status(status).json({
        ok: healthy,
        status: healthy ? 'healthy' : 'unhealthy',
        database: db.engine,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    } catch {
      return res.status(503).json({
        ok: false,
        status: 'unhealthy',
        database: db.engine,
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}
