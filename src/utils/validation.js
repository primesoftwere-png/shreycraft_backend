import { CONTACT_STATUSES } from '../data/portfolioDefaults.js';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Trims and removes unsafe ASCII control characters from user input.
 */
export function sanitizeText(value, { preserveNewlines = false } = {}) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(CONTROL_CHARS_RE, '');
  if (preserveNewlines) {
    return cleaned.replace(/\r\n/g, '\n').trim();
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

/**
 * Validates and normalizes incoming public project inquiry payloads.
 */
export function validateInquiryPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  // Silent honeypot trap for automated spam bots
  const honeypot = sanitizeText(body._gotcha || body.website || '');
  if (honeypot) {
    return { spam: true };
  }

  const name = sanitizeText(body.name);
  const email = sanitizeText(body.email).toLowerCase();
  const phone = sanitizeText(body.phone);
  const projectType = sanitizeText(body.projectType) || 'Business Website';
  const message = sanitizeText(body.message, { preserveNewlines: true });
  const source = sanitizeText(body.source) || 'portfolio-contact-form';

  if (!name || name.length > 120) {
    return { error: 'Please provide your name (max 120 characters).' };
  }
  if (!EMAIL_RE.test(email) || email.length > 160) {
    return { error: 'Please provide a valid email address.' };
  }
  if (phone.length > 80) {
    return { error: 'Phone / company must be 80 characters or fewer.' };
  }
  if (projectType.length > 80) {
    return { error: 'Project type must be 80 characters or fewer.' };
  }
  if (!message || message.length > 4000) {
    return { error: 'Please provide project details (max 4000 characters).' };
  }

  return {
    data: {
      name,
      email,
      phone,
      projectType,
      message,
      source: source.slice(0, 64),
    },
  };
}

/**
 * Validates admin updates to an existing inquiry.
 */
export function validateInquiryUpdatePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const patch = {};

  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    const status = sanitizeText(body.status);
    if (!CONTACT_STATUSES.includes(status)) {
      return { error: `Status must be one of: ${CONTACT_STATUSES.join(', ')}.` };
    }
    patch.status = status;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'adminNotes')) {
    if (typeof body.adminNotes !== 'string') {
      return { error: 'Admin notes must be a string.' };
    }
    const adminNotes = sanitizeText(body.adminNotes, { preserveNewlines: true });
    if (adminNotes.length > 2000) {
      return { error: 'Admin notes must be 2000 characters or fewer.' };
    }
    patch.adminNotes = adminNotes;
  }

  if (Object.keys(patch).length === 0) {
    return { error: `Provide a valid status (${CONTACT_STATUSES.join(', ')}) or adminNotes.` };
  }

  return { data: patch };
}

/**
 * Validates admin login request payloads.
 */
export function validateLoginPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Please enter both email and password.' };
  }
  const email = sanitizeText(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!EMAIL_RE.test(email) || !password) {
    return { error: 'Please enter both email and password.' };
  }
  return { data: { email, password } };
}

/**
 * Validates admin password rotation payloads.
 */
export function validateChangePasswordPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (!currentPassword || !newPassword) {
    return { error: 'Both currentPassword and newPassword are required.' };
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return { error: 'New password must be between 8 and 128 characters.' };
  }
  if (currentPassword === newPassword) {
    return { error: 'New password must differ from your current password.' };
  }
  return { data: { currentPassword, newPassword } };
}

function isValidHttpUrl(value) {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeStringArray(value, maxItems = 12, maxLength = 120) {
  if (!Array.isArray(value)) return null;
  const cleaned = value
    .map((item) => sanitizeText(typeof item === 'string' ? item : ''))
    .filter(Boolean)
    .slice(0, maxItems)
    .map((item) => item.slice(0, maxLength));
  return cleaned;
}

/**
 * Validates project creation or partial update payloads for the portfolio CMS.
 */
export function validateProjectPayload(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const out = {};

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'name')) {
    const name = sanitizeText(body.name);
    if (!name || name.length > 120) {
      return { error: 'Project name is required (max 120 characters).' };
    }
    out.name = name;
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'slug')) {
    const rawSlug = sanitizeText(body.slug || out.name || '').toLowerCase();
    const slug = rawSlug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!slug || slug.length > 80) {
      return { error: 'Valid project slug is required.' };
    }
    out.slug = slug;
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'type')) {
    const type = sanitizeText(body.type);
    if (!type || type.length > 80) {
      return { error: 'Project category type is required (max 80 characters).' };
    }
    out.type = type;
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'projectType')) {
    out.projectType = sanitizeText(body.projectType) || 'Business Website';
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'tagline')) {
    out.tagline = sanitizeText(body.tagline).slice(0, 200);
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'description')) {
    const description = sanitizeText(body.description, { preserveNewlines: true });
    if (!description || description.length > 1500) {
      return { error: 'Project description is required (max 1500 characters).' };
    }
    out.description = description;
  }

  if (!partial || Object.prototype.hasOwnProperty.call(body, 'url')) {
    const url = sanitizeText(body.url);
    if (!url || !isValidHttpUrl(url)) {
      return { error: 'Valid live project URL (http/https) is required.' };
    }
    out.url = url;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'adminUrl') || Object.prototype.hasOwnProperty.call(body, 'admin')) {
    const adminUrl = sanitizeText(body.adminUrl ?? body.admin);
    if (!isValidHttpUrl(adminUrl)) {
      return { error: 'Admin URL must be a valid http/https URL.' };
    }
    out.adminUrl = adminUrl;
  } else if (!partial) {
    out.adminUrl = '';
  }

  if (Object.prototype.hasOwnProperty.call(body, 'image')) {
    const image = sanitizeText(body.image);
    if (!isValidHttpUrl(image)) {
      return { error: 'Image URL must be a valid http/https URL.' };
    }
    out.image = image;
  } else if (!partial) {
    out.image = '';
  }

  if (Object.prototype.hasOwnProperty.call(body, 'stack')) {
    const stack = normalizeStringArray(body.stack, 10, 50);
    if (!stack) return { error: 'stack must be an array of strings.' };
    out.stack = stack;
  } else if (!partial) {
    out.stack = [];
  }

  if (Object.prototype.hasOwnProperty.call(body, 'features')) {
    const features = normalizeStringArray(body.features, 12, 140);
    if (!features) return { error: 'features must be an array of strings.' };
    out.features = features;
  } else if (!partial) {
    out.features = [];
  }

  if (Object.prototype.hasOwnProperty.call(body, 'outcome')) {
    out.outcome = sanitizeText(body.outcome).slice(0, 300);
  } else if (!partial) {
    out.outcome = '';
  }

  if (Object.prototype.hasOwnProperty.call(body, 'code')) {
    out.code = sanitizeText(body.code).slice(0, 16);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'color')) {
    out.color = sanitizeText(body.color).slice(0, 32) || 'cafe';
  } else if (!partial) {
    out.color = 'cafe';
  }

  if (Object.prototype.hasOwnProperty.call(body, 'visual')) {
    out.visual = sanitizeText(body.visual).slice(0, 32) || 'cafe';
  } else if (!partial) {
    out.visual = 'cafe';
  }

  if (Object.prototype.hasOwnProperty.call(body, 'sortOrder')) {
    const sortOrder = Number(body.sortOrder);
    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
      return { error: 'sortOrder must be an integer between 0 and 9999.' };
    }
    out.sortOrder = sortOrder;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'published')) {
    out.published = Boolean(body.published);
  }

  if (partial && Object.keys(out).length === 0) {
    return { error: 'No valid project fields provided to update.' };
  }

  return { data: out };
}

/**
 * Escapes a single CSV field and guards spreadsheet tools against formula injection.
 */
export function escapeCsvCell(val) {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}
