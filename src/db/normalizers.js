import { CONTACT_STATUSES } from '../data/portfolioDefaults.js';

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Maps a raw SQLite or MongoDB inquiry record into a canonical API object.
 */
export function normalizeInquiry(row) {
  const createdAt = String(row.createdAt || row.created_at || new Date().toISOString());
  const updatedAt = String(row.updatedAt || row.updated_at || createdAt);
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: String(row.phone || ''),
    projectType: String(row.projectType || row.project_type || 'Business Website'),
    message: String(row.message),
    status: CONTACT_STATUSES.includes(row.status) ? row.status : 'New',
    adminNotes: String(row.adminNotes ?? row.admin_notes ?? ''),
    source: String(row.source || 'portfolio-contact-form'),
    createdAt,
    updatedAt,
  };
}

/**
 * Maps a raw SQLite or MongoDB admin record into a canonical API object.
 */
export function normalizeAdmin(row, includePassword = false) {
  const createdAt = String(row.createdAt || row.created_at || new Date().toISOString());
  const updatedAt = String(row.updatedAt || row.updated_at || createdAt);
  const rawTokenVersion = row.tokenVersion ?? row.token_version;
  const admin = {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email).toLowerCase(),
    role: String(row.role || 'admin'),
    tokenVersion: Number.isInteger(Number(rawTokenVersion)) && Number(rawTokenVersion) > 0
      ? Number(rawTokenVersion)
      : 1,
    lastLoginAt: row.lastLoginAt || row.last_login_at ? String(row.lastLoginAt || row.last_login_at) : null,
    createdAt,
    updatedAt,
  };
  if (includePassword) {
    admin.passwordHash = String(row.passwordHash || row.password_hash);
  }
  return admin;
}

/**
 * Maps a raw SQLite or MongoDB portfolio project record into a canonical API object.
 */
export function normalizeProject(row) {
  const createdAt = String(row.createdAt || row.created_at || new Date().toISOString());
  const updatedAt = String(row.updatedAt || row.updated_at || createdAt);
  const adminUrl = String(row.adminUrl ?? row.admin_url ?? row.admin ?? '');
  return {
    id: String(row.id),
    code: String(row.code || '00'),
    slug: String(row.slug),
    name: String(row.name),
    type: String(row.type),
    projectType: String(row.projectType || row.project_type || 'Business Website'),
    tagline: String(row.tagline || ''),
    description: String(row.description || ''),
    url: String(row.url),
    adminUrl,
    admin: adminUrl,
    image: String(row.image || ''),
    stack: parseJsonArray(row.stack ?? row.stack_json),
    color: String(row.color || 'cafe'),
    visual: String(row.visual || 'cafe'),
    features: parseJsonArray(row.features ?? row.features_json),
    outcome: String(row.outcome || ''),
    sortOrder: Number(row.sortOrder ?? row.sort_order ?? 0),
    published: Boolean(row.published === undefined ? true : row.published),
    createdAt,
    updatedAt,
  };
}
