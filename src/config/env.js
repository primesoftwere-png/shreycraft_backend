import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../..');

const VALID_SAMESITE = new Set(['auto', 'lax', 'none', 'strict']);

function parsePositiveInt(raw, fallback, name, max = Number.MAX_SAFE_INTEGER) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(String(raw).trim());
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > max) {
    throw new Error(`Invalid ${name} environment variable: "${raw}"`);
  }
  return parsed;
}

function parseTrustProxy(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return 1;
  const val = String(raw).trim().toLowerCase();
  if (val === 'true') return true;
  if (val === 'false' || val === '0') return false;
  const parsed = Number(val);
  if (Number.isInteger(parsed) && parsed >= 0) return parsed;
  throw new Error(`Invalid TRUST_PROXY environment variable: "${raw}"`);
}

function parseBoolean(raw, fallback = false) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const val = String(raw).trim().toLowerCase();
  if (val === 'true' || val === '1' || val === 'yes') return true;
  if (val === 'false' || val === '0' || val === 'no') return false;
  return fallback;
}

function parseSameSite(raw) {
  const val = (raw === undefined || raw === null ? 'auto' : String(raw).trim().toLowerCase()) || 'auto';
  if (!VALID_SAMESITE.has(val)) {
    throw new Error(`Invalid COOKIE_SAMESITE environment variable: "${raw}"`);
  }
  return val;
}

/**
 * Loads and validates backend configuration from `.env` and process environment.
 */
export function loadEnv(overrides = {}) {
  const { skipDotenv = false, ...envOverrides } = overrides;
  let fileEnv = {};
  if (!skipDotenv) {
    const envPath = path.join(ROOT_DIR, '.env');
    if (fs.existsSync(envPath)) {
      fileEnv = dotenv.parse(fs.readFileSync(envPath));
    }
  }

  const read = (key) => {
    if (Object.prototype.hasOwnProperty.call(envOverrides, key)) {
      return envOverrides[key];
    }
    if (Object.prototype.hasOwnProperty.call(process.env, key)) {
      return process.env[key];
    }
    return fileEnv[key];
  };

  const nodeEnv = String(read('NODE_ENV') ?? 'development').trim() || 'development';
  const defaultOrigins =
    'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,https://shreycraft.online,https://www.shreycraft.online';
  const corsRaw = String(read('CORS_ORIGIN') ?? defaultOrigins).trim();
  const corsOrigins = corsRaw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  const rawSqlitePath = String(read('SQLITE_PATH') ?? '').trim();
  const isVercel = Boolean(read('VERCEL'));
  const defaultSqlitePath = isVercel
    ? path.join(os.tmpdir(), 'shreycraft-portfolio.db')
    : path.join(ROOT_DIR, 'data', 'portfolio.db');
  const rawDistDir = String(read('FRONTEND_DIST_DIR') ?? '').trim();

  const configuredSecret = String(read('AUTH_SECRET') ?? '').trim();
  const authSecret = configuredSecret || crypto.randomBytes(32).toString('hex');

  const smtpHost = String(read('SMTP_HOST') ?? '').trim();
  const smtpUser = String(read('SMTP_USER') ?? '').trim();
  const smtpPass = String(read('SMTP_PASS') ?? '').trim();

  return Object.freeze({
    NODE_ENV: nodeEnv,
    IS_PROD: nodeEnv === 'production',
    PORT: parsePositiveInt(read('PORT'), 3001, 'PORT', 65535),
    HOST: String(read('HOST') ?? '0.0.0.0').trim() || '0.0.0.0',
    TRUST_PROXY: parseTrustProxy(read('TRUST_PROXY')),
    CORS_ORIGIN: corsRaw,
    CORS_ORIGINS: Object.freeze(corsOrigins),
    COOKIE_SAMESITE: parseSameSite(read('COOKIE_SAMESITE')),
    MONGODB_URI: String(read('MONGODB_URI') ?? '').trim(),
    MONGODB_DB: String(read('MONGODB_DB') ?? 'shreycraft_portfolio').trim() || 'shreycraft_portfolio',
    SQLITE_PATH: rawSqlitePath ? path.resolve(ROOT_DIR, rawSqlitePath) : defaultSqlitePath,
    FRONTEND_DIST_DIR: rawDistDir ? path.resolve(ROOT_DIR, rawDistDir) : '',
    AUTH_SECRET: authSecret,
    AUTH_SECRET_CONFIGURED: Boolean(configuredSecret),
    AUTH_TOKEN_TTL_HOURS: parsePositiveInt(
      read('AUTH_TOKEN_TTL_HOURS'),
      168,
      'AUTH_TOKEN_TTL_HOURS',
      24 * 365
    ),
    ADMIN_NAME: String(read('ADMIN_NAME') ?? 'Shrey Ponkiya').trim() || 'Shrey Ponkiya',
    ADMIN_EMAIL:
      (String(read('ADMIN_EMAIL') ?? 'shreyponkiya@gmail.com').trim() || 'shreyponkiya@gmail.com').toLowerCase(),
    ADMIN_PASSWORD: String(read('ADMIN_PASSWORD') ?? '').trim(),
    SITE_URL: String(read('SITE_URL') ?? 'https://shreycraft.online').trim() || 'https://shreycraft.online',
    OWNER_EMAIL:
      (String(read('OWNER_EMAIL') ?? 'shreyponkiya@gmail.com').trim() || 'shreyponkiya@gmail.com').toLowerCase(),
    SMTP_HOST: smtpHost,
    SMTP_PORT: parsePositiveInt(read('SMTP_PORT'), 587, 'SMTP_PORT', 65535),
    SMTP_SECURE: parseBoolean(read('SMTP_SECURE'), false),
    SMTP_USER: smtpUser,
    SMTP_PASS: smtpPass,
    SMTP_FROM:
      String(read('SMTP_FROM') ?? '').trim() ||
      (smtpUser ? `SHREYCRAFT Portfolio <${smtpUser}>` : 'SHREYCRAFT Portfolio <shreyponkiya@gmail.com>'),
    SMTP_ENABLED: Boolean(smtpHost && smtpUser && smtpPass),
  });
}

export const env = loadEnv();
