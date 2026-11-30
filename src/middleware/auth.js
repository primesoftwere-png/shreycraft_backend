import { extractToken, verifyAdminToken } from '../utils/auth.js';

/**
 * Resolves the currently authenticated admin record if the request holds a valid session token.
 */
export async function resolveAuthenticatedAdmin(req, db, config) {
  const token = extractToken(req);
  if (!token) return null;

  const payload = verifyAdminToken(token, config);
  if (!payload) return null;

  const admin = await db.findAdminById(payload.sub);
  if (!admin) return null;

  // Reject tokens minted before a password change
  if (typeof payload.tv === 'number' && payload.tv !== admin.tokenVersion) {
    return null;
  }

  return admin;
}

/**
 * Express middleware enforcing an authenticated admin session.
 */
export function createRequireAdmin(db, config) {
  return async function requireAdmin(req, res, next) {
    const admin = await resolveAuthenticatedAdmin(req, db, config);
    if (!admin) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    req.admin = admin;
    return next();
  };
}
