import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CONTACT_STATUSES } from '../data/portfolioDefaults.js';
import { normalizeAdmin, normalizeInquiry, normalizeProject } from './normalizers.js';

function ensureColumns(db, table, expectedColumns) {
  const existing = new Set(
    db.prepare(`PRAGMA table_info(${table})`).all().map((col) => col.name)
  );
  for (const [name, definition] of expectedColumns) {
    if (!existing.has(name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    }
  }
}

/**
 * Creates a persistent SQLite database adapter backed by Node's built-in node:sqlite.
 */
export async function createSqliteAdapter(config) {
  const { DatabaseSync } = await import('node:sqlite');
  const dbPath = config.SQLITE_PATH;

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS inquiries (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      project_type TEXT NOT NULL DEFAULT 'Business Website',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New',
      admin_notes TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'portfolio-contact-form',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_inquiries_created_at ON inquiries(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_inquiries_status ON inquiries(status);

    CREATE TABLE IF NOT EXISTS admins (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      token_version INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT ''
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_email ON admins(email);

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL DEFAULT '00',
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      project_type TEXT NOT NULL DEFAULT 'Business Website',
      tagline TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      url TEXT NOT NULL,
      admin_url TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      stack_json TEXT NOT NULL DEFAULT '[]',
      color TEXT NOT NULL DEFAULT 'cafe',
      visual TEXT NOT NULL DEFAULT 'cafe',
      features_json TEXT NOT NULL DEFAULT '[]',
      outcome TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      published INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_slug ON projects(slug);
    CREATE INDEX IF NOT EXISTS idx_projects_sort ON projects(sort_order ASC, created_at ASC);
  `);

  ensureColumns(db, 'inquiries', [
    ['admin_notes', "TEXT NOT NULL DEFAULT ''"],
    ['source', "TEXT NOT NULL DEFAULT 'portfolio-contact-form'"],
    ['updated_at', "TEXT NOT NULL DEFAULT ''"],
  ]);
  ensureColumns(db, 'admins', [
    ['token_version', 'INTEGER NOT NULL DEFAULT 1'],
    ['last_login_at', 'TEXT'],
    ['updated_at', "TEXT NOT NULL DEFAULT ''"],
  ]);

  const pingStmt = db.prepare('SELECT 1 AS ok');
  const countInquiriesStmt = db.prepare('SELECT COUNT(*) AS count FROM inquiries');
  const selectInquiryByIdStmt = db.prepare('SELECT * FROM inquiries WHERE id = ?');
  const insertInquiryStmt = db.prepare(`
    INSERT INTO inquiries (
      id, name, email, phone, project_type, message, status, admin_notes, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const deleteInquiryStmt = db.prepare('DELETE FROM inquiries WHERE id = ?');
  const statusCountsStmt = db.prepare(
    'SELECT status, COUNT(*) AS count FROM inquiries GROUP BY status'
  );
  const projectTypeCountsStmt = db.prepare(
    'SELECT project_type AS projectType, COUNT(*) AS count FROM inquiries GROUP BY project_type'
  );

  const countAdminsStmt = db.prepare('SELECT COUNT(*) AS count FROM admins');
  const selectAdminByEmailStmt = db.prepare('SELECT * FROM admins WHERE email = ?');
  const selectAdminByIdStmt = db.prepare('SELECT * FROM admins WHERE id = ?');
  const insertAdminStmt = db.prepare(`
    INSERT INTO admins (id, name, email, password_hash, role, token_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const updateAdminStmt = db.prepare(`
    UPDATE admins SET name = ?, password_hash = ?, role = ?, token_version = token_version + 1, updated_at = ? WHERE email = ?
  `);
  const updateAdminPasswordStmt = db.prepare(`
    UPDATE admins
    SET password_hash = ?, token_version = token_version + 1, updated_at = ?
    WHERE id = ?
  `);
  const touchAdminLoginStmt = db.prepare('UPDATE admins SET last_login_at = ? WHERE id = ?');

  const countProjectsStmt = db.prepare('SELECT COUNT(*) AS count FROM projects');
  const selectProjectByIdStmt = db.prepare('SELECT * FROM projects WHERE id = ?');
  const selectProjectBySlugStmt = db.prepare('SELECT * FROM projects WHERE slug = ?');
  const insertProjectStmt = db.prepare(`
    INSERT INTO projects (
      id, code, slug, name, type, project_type, tagline, description, url, admin_url,
      image, stack_json, color, visual, features_json, outcome, sort_order, published,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const deleteProjectStmt = db.prepare('DELETE FROM projects WHERE id = ?');

  return {
    engine: 'sqlite',
    dbPath,

    async ping() {
      const row = pingStmt.get();
      return Boolean(row && row.ok === 1);
    },

    async listInquiries({ status, search, limit, offset } = {}) {
      const where = [];
      const params = [];

      if (status && status !== 'All') {
        where.push('status = ?');
        params.push(status);
      }
      if (search && search.trim()) {
        const pattern = `%${search.trim().toLowerCase()}%`;
        where.push(
          '(LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(phone) LIKE ? OR LOWER(project_type) LIKE ? OR LOWER(message) LIKE ? OR LOWER(admin_notes) LIKE ?)'
        );
        params.push(pattern, pattern, pattern, pattern, pattern, pattern);
      }

      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      let sql = `SELECT * FROM inquiries ${whereSql} ORDER BY created_at DESC`;

      if (Number.isInteger(limit) && limit > 0) {
        sql += ' LIMIT ?';
        params.push(limit);
        if (Number.isInteger(offset) && offset >= 0) {
          sql += ' OFFSET ?';
          params.push(offset);
        }
      }

      const rows = db.prepare(sql).all(...params);
      return rows.map(normalizeInquiry);
    },

    async countInquiries() {
      return Number(countInquiriesStmt.get()?.count || 0);
    },

    async getInquiryStats() {
      const counts = Object.fromEntries(CONTACT_STATUSES.map((s) => [s, 0]));
      let total = 0;
      for (const row of statusCountsStmt.all()) {
        const count = Number(row.count || 0);
        total += count;
        if (Object.prototype.hasOwnProperty.call(counts, row.status)) {
          counts[row.status] = count;
        }
      }
      const byProjectType = {};
      for (const row of projectTypeCountsStmt.all()) {
        byProjectType[String(row.projectType)] = Number(row.count || 0);
      }
      return { total, counts, byProjectType };
    },

    async findInquiryById(id) {
      const row = selectInquiryByIdStmt.get(id);
      return row ? normalizeInquiry(row) : null;
    },

    async createInquiry(data) {
      const now = new Date().toISOString();
      const entry = normalizeInquiry({
        id: crypto.randomUUID(),
        name: data.name,
        email: data.email,
        phone: data.phone,
        projectType: data.projectType,
        message: data.message,
        status: 'New',
        adminNotes: '',
        source: data.source || 'portfolio-contact-form',
        createdAt: now,
        updatedAt: now,
      });
      insertInquiryStmt.run(
        entry.id,
        entry.name,
        entry.email,
        entry.phone,
        entry.projectType,
        entry.message,
        entry.status,
        entry.adminNotes,
        entry.source,
        entry.createdAt,
        entry.updatedAt
      );
      return entry;
    },

    async updateInquiry(id, patch) {
      const sets = [];
      const params = [];
      if (Object.prototype.hasOwnProperty.call(patch, 'status')) {
        sets.push('status = ?');
        params.push(patch.status);
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'adminNotes')) {
        sets.push('admin_notes = ?');
        params.push(patch.adminNotes);
      }
      if (sets.length === 0) return this.findInquiryById(id);

      sets.push('updated_at = ?');
      params.push(new Date().toISOString(), id);

      const info = db
        .prepare(`UPDATE inquiries SET ${sets.join(', ')} WHERE id = ?`)
        .run(...params);
      if (info.changes === 0) return null;
      return this.findInquiryById(id);
    },

    async deleteInquiry(id) {
      const info = deleteInquiryStmt.run(id);
      return info.changes > 0;
    },

    async countAdmins() {
      return Number(countAdminsStmt.get()?.count || 0);
    },

    async findAdminByEmail(email) {
      const normalized = String(email || '').trim().toLowerCase();
      if (!normalized) return null;
      const row = selectAdminByEmailStmt.get(normalized);
      return row ? normalizeAdmin(row, true) : null;
    },

    async findAdminById(id) {
      const row = selectAdminByIdStmt.get(id);
      return row ? normalizeAdmin(row, false) : null;
    },

    async upsertAdmin({ name, email, passwordHash, role = 'admin' }) {
      const normalizedEmail = String(email).trim().toLowerCase();
      const now = new Date().toISOString();
      const existing = selectAdminByEmailStmt.get(normalizedEmail);
      if (existing) {
        updateAdminStmt.run(name, passwordHash, role, now, normalizedEmail);
        const updated = selectAdminByIdStmt.get(existing.id);
        return normalizeAdmin(updated, false);
      }
      const id = crypto.randomUUID();
      insertAdminStmt.run(id, name, normalizedEmail, passwordHash, role, now, now);
      const inserted = selectAdminByIdStmt.get(id);
      return normalizeAdmin(inserted, false);
    },

    async updateAdminPassword(id, passwordHash) {
      const now = new Date().toISOString();
      const info = updateAdminPasswordStmt.run(passwordHash, now, id);
      if (info.changes === 0) return null;
      return this.findAdminById(id);
    },

    async touchAdminLogin(id) {
      touchAdminLoginStmt.run(new Date().toISOString(), id);
    },

    async listProjects({ includeUnpublished = false } = {}) {
      const sql = includeUnpublished
        ? 'SELECT * FROM projects ORDER BY sort_order ASC, created_at ASC'
        : 'SELECT * FROM projects WHERE published = 1 ORDER BY sort_order ASC, created_at ASC';
      return db.prepare(sql).all().map(normalizeProject);
    },

    async countProjects() {
      return Number(countProjectsStmt.get()?.count || 0);
    },

    async findProjectById(id) {
      const row = selectProjectByIdStmt.get(id);
      return row ? normalizeProject(row) : null;
    },

    async upsertProject(data) {
      const now = new Date().toISOString();
      const existing = selectProjectBySlugStmt.get(data.slug);
      if (existing) {
        db.prepare(`
          UPDATE projects
          SET code = ?, name = ?, type = ?, project_type = ?, tagline = ?, description = ?,
              url = ?, admin_url = ?, image = ?, stack_json = ?, color = ?, visual = ?,
              features_json = ?, outcome = ?, sort_order = ?, published = ?, updated_at = ?
          WHERE slug = ?
        `).run(
          data.code || existing.code,
          data.name,
          data.type,
          data.projectType || 'Business Website',
          data.tagline || '',
          data.description,
          data.url,
          data.adminUrl || '',
          data.image || '',
          JSON.stringify(data.stack || []),
          data.color || 'cafe',
          data.visual || 'cafe',
          JSON.stringify(data.features || []),
          data.outcome || '',
          data.sortOrder ?? existing.sort_order ?? 0,
          data.published === false ? 0 : 1,
          now,
          data.slug
        );
        return normalizeProject(selectProjectBySlugStmt.get(data.slug));
      }

      const id = crypto.randomUUID();
      const nextIndex = (await this.countProjects()) + 1;
      const code = data.code || String(nextIndex).padStart(2, '0');
      const sortOrder = data.sortOrder ?? nextIndex;
      insertProjectStmt.run(
        id,
        code,
        data.slug,
        data.name,
        data.type,
        data.projectType || 'Business Website',
        data.tagline || '',
        data.description,
        data.url,
        data.adminUrl || '',
        data.image || '',
        JSON.stringify(data.stack || []),
        data.color || 'cafe',
        data.visual || 'cafe',
        JSON.stringify(data.features || []),
        data.outcome || '',
        sortOrder,
        data.published === false ? 0 : 1,
        now,
        now
      );
      return normalizeProject(selectProjectByIdStmt.get(id));
    },

    async updateProject(id, patch) {
      const existing = selectProjectByIdStmt.get(id);
      if (!existing) return null;

      const columnMap = {
        code: ['code', (v) => v],
        slug: ['slug', (v) => v],
        name: ['name', (v) => v],
        type: ['type', (v) => v],
        projectType: ['project_type', (v) => v],
        tagline: ['tagline', (v) => v],
        description: ['description', (v) => v],
        url: ['url', (v) => v],
        adminUrl: ['admin_url', (v) => v],
        image: ['image', (v) => v],
        stack: ['stack_json', (v) => JSON.stringify(v)],
        color: ['color', (v) => v],
        visual: ['visual', (v) => v],
        features: ['features_json', (v) => JSON.stringify(v)],
        outcome: ['outcome', (v) => v],
        sortOrder: ['sort_order', (v) => v],
        published: ['published', (v) => (v ? 1 : 0)],
      };

      const sets = [];
      const params = [];
      for (const [key, [col, transform]] of Object.entries(columnMap)) {
        if (Object.prototype.hasOwnProperty.call(patch, key)) {
          sets.push(`${col} = ?`);
          params.push(transform(patch[key]));
        }
      }
      if (sets.length === 0) return normalizeProject(existing);

      sets.push('updated_at = ?');
      params.push(new Date().toISOString(), id);

      db.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`).run(...params);
      return this.findProjectById(id);
    },

    async deleteProject(id) {
      const info = deleteProjectStmt.run(id);
      return info.changes > 0;
    },

    async close() {
      db.close();
    },
  };
}
