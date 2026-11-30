import crypto from 'node:crypto';
import { env as defaultEnv } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'shreycraft_admin_session';
const TOKEN_ISSUER = 'shreycraft-backend';

/**
 * Hashes a plain-text password using salted scrypt.
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

/**
 * Verifies a candidate password against a stored salted scrypt hash in constant time.
 */
export function verifyPassword(password, storedHash) {
  if (!password || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function encodeBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function decodeBase64Url(str) {
  const normalized = str.replaceAll('-', '+').replaceAll('_', '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64').toString('utf8');
}

/**
 * Signs an HS256 JWT token for an authenticated admin record.
 */
export function signAdminToken(admin, config = defaultEnv) {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = config.AUTH_TOKEN_TTL_HOURS * 3600;
  const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = encodeBase64Url(
    JSON.stringify({
      sub: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role || 'admin',
      tv: Number.isInteger(admin.tokenVersion) ? admin.tokenVersion : 1,
      iss: TOKEN_ISSUER,
      iat: nowSec,
      exp: nowSec + ttlSec,
    })
  );
  const data = `${header}.${payload}`;
  const sig = encodeBase64Url(
    crypto.createHmac('sha256', config.AUTH_SECRET).update(data).digest()
  );
  return `${data}.${sig}`;
}

/**
 * Verifies an HS256 admin JWT token signature, issuer, and expiry.
 */
export function verifyAdminToken(token, config = defaultEnv) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, payload, signature] = parts;
  const data = `${header}.${payload}`;
  const expectedSig = encodeBase64Url(
    crypto.createHmac('sha256', config.AUTH_SECRET).update(data).digest()
  );

  const actualBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSig);
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(decodeBase64Url(payload));
    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.iss !== TOKEN_ISSUER || parsed.exp <= nowSec) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Parses an HTTP Cookie header into key/value pairs.
 */
export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Extracts a session token from Authorization Bearer header or HttpOnly session cookie.
 */
export function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || '';
}

function isHttpsRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return Boolean(req.secure || proto === 'https');
}

function isCrossOriginRequest(req) {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host.toLowerCase() !== String(host).split(',')[0].trim().toLowerCase();
  } catch {
    return false;
  }
}

function resolveCookieAttributes(req, config) {
  const https = isHttpsRequest(req);
  const mode = config.COOKIE_SAMESITE || 'auto';

  let sameSite = 'Lax';
  let secure = https;

  if (mode === 'none') {
    sameSite = 'None';
    secure = true;
  } else if (mode === 'strict') {
    sameSite = 'Strict';
  } else if (mode === 'lax') {
    sameSite = 'Lax';
  } else if (https && isCrossOriginRequest(req)) {
    // Allow cross-origin frontend (e.g. https://shreycraft.online -> backend) over HTTPS
    sameSite = 'None';
    secure = true;
  }

  return { sameSite, secure };
}

function buildCookieString(req, token, maxAge, config) {
  const { sameSite, secure } = resolveCookieAttributes(req, config);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    `SameSite=${sameSite}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

/**
 * Sets the signed HttpOnly session cookie on the response.
 */
export function setSessionCookie(req, res, token, config = defaultEnv) {
  const maxAge = config.AUTH_TOKEN_TTL_HOURS * 3600;
  res.setHeader('Set-Cookie', buildCookieString(req, token, maxAge, config));
}

/**
 * Clears the admin session cookie on logout.
 */
export function clearSessionCookie(req, res, config = defaultEnv) {
  res.setHeader('Set-Cookie', buildCookieString(req, '', 0, config));
}
