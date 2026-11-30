import { Router } from 'express';
import { resolveAuthenticatedAdmin } from '../middleware/auth.js';
import {
  clearSessionCookie,
  hashPassword,
  setSessionCookie,
  signAdminToken,
  verifyPassword,
} from '../utils/auth.js';
import { createRateLimiter } from '../utils/rateLimit.js';
import {
  validateChangePasswordPayload,
  validateLoginPayload,
} from '../utils/validation.js';

/**
 * Creates authentication routes for admin session inspection, sign-in, sign-out, and password rotation.
 */
export function createAuthRouter({ db, config, requireAdmin }) {
  const router = Router();

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 12,
    skipSuccessful: true,
    keyGenerator: (req) => req.ip || 'unknown',
    message: 'Too many login attempts. Please wait a few minutes and try again.',
  });

  router.get('/me', async (req, res) => {
    const admin = await resolveAuthenticatedAdmin(req, db, config);
    if (!admin) {
      return res.json({ authenticated: false, admin: null });
    }
    return res.json({ authenticated: true, admin });
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const { data, error } = validateLoginPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const adminRecord = await db.findAdminByEmail(data.email);
    if (!adminRecord || !verifyPassword(data.password, adminRecord.passwordHash)) {
      loginLimiter.recordFailure(req);
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    loginLimiter.clear(req);
    await db.touchAdminLogin(adminRecord.id);

    const admin = {
      id: adminRecord.id,
      name: adminRecord.name,
      email: adminRecord.email,
      role: adminRecord.role,
      tokenVersion: adminRecord.tokenVersion,
    };
    const token = signAdminToken(admin, config);
    setSessionCookie(req, res, token, config);

    return res.json({ authenticated: true, admin, token });
  });

  router.post('/logout', (req, res) => {
    clearSessionCookie(req, res, config);
    return res.json({ ok: true });
  });

  router.post('/change-password', requireAdmin, async (req, res) => {
    const { data, error } = validateChangePasswordPayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const adminRecord = await db.findAdminByEmail(req.admin.email);
    if (!adminRecord || !verifyPassword(data.currentPassword, adminRecord.passwordHash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const updated = await db.updateAdminPassword(adminRecord.id, hashPassword(data.newPassword));
    const token = signAdminToken(updated, config);
    setSessionCookie(req, res, token, config);

    return res.json({ ok: true, admin: updated, token });
  });

  return router;
}
