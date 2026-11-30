import crypto from 'node:crypto';
import { MongoClient } from 'mongodb';
import { CONTACT_STATUSES } from '../data/portfolioDefaults.js';
import { normalizeAdmin, normalizeInquiry, normalizeProject } from './normalizers.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Creates a persistent MongoDB database adapter using the official MongoDB driver.
 */
export async function createMongoAdapter(config) {
  const client = new MongoClient(config.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
  });
  await client.connect();

  const database = client.db(config.MONGODB_DB);
  const inquiries = database.collection('inquiries');
  const admins = database.collection('admins');
  const projects = database.collection('projects');

  await Promise.all([
    inquiries.createIndex({ createdAt: -1 }),
    inquiries.createIndex({ status: 1, createdAt: -1 }),
    admins.createIndex({ email: 1 }, { unique: true }),
    projects.createIndex({ slug: 1 }, { unique: true }),
    projects.createIndex({ sortOrder: 1, createdAt: 1 }),
  ]);

  return {
    engine: 'mongodb',

    async ping() {
      const result = await database.command({ ping: 1 });
      return Boolean(result && result.ok === 1);
    },

    async listInquiries({ status, search, limit, offset } = {}) {
      const filter = {};
      if (status && status !== 'All') {
        filter.status = status;
      }
      if (search && search.trim()) {
        const rx = new RegExp(escapeRegex(search.trim()), 'i');
        filter.$or = [
          { name: rx },
          { email: rx },
          { phone: rx },
          { projectType: rx },
          { message: rx },
          { adminNotes: rx },
        ];
      }

      let cursor = inquiries.find(filter, { projection: { _id: 0 } }).sort({ createdAt: -1 });
      if (Number.isInteger(offset) && offset >= 0) {
        cursor = cursor.skip(offset);
      }
      if (Number.isInteger(limit) && limit > 0) {
        cursor = cursor.limit(limit);
      }

      const docs = await cursor.toArray();
      return docs.map(normalizeInquiry);
    },

    async countInquiries() {
      return inquiries.countDocuments();
    },

    async getInquiryStats() {
      const [statusRows, typeRows] = await Promise.all([
        inquiries.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]).toArray(),
        inquiries.aggregate([{ $group: { _id: '$projectType', count: { $sum: 1 } } }]).toArray(),
      ]);

      const counts = Object.fromEntries(CONTACT_STATUSES.map((s) => [s, 0]));
      let total = 0;
      for (const row of statusRows) {
        const count = Number(row.count || 0);
        total += count;
        if (Object.prototype.hasOwnProperty.call(counts, row._id)) {
          counts[row._id] = count;
        }
      }
      const byProjectType = {};
      for (const row of typeRows) {
        byProjectType[String(row._id || 'Business Website')] = Number(row.count || 0);
      }
      return { total, counts, byProjectType };
    },

    async findInquiryById(id) {
      const doc = await inquiries.findOne({ id }, { projection: { _id: 0 } });
      return doc ? normalizeInquiry(doc) : null;
    },

    async createInquiry(data) {
      const now = new Date().toISOString();
      const doc = normalizeInquiry({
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
      await inquiries.insertOne({ ...doc });
      return doc;
    },

    async updateInquiry(id, patch) {
      const updateFields = { updatedAt: new Date().toISOString() };
      if (Object.prototype.hasOwnProperty.call(patch, 'status')) {
        updateFields.status = patch.status;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'adminNotes')) {
        updateFields.adminNotes = patch.adminNotes;
      }

      const result = await inquiries.findOneAndUpdate(
        { id },
        { $set: updateFields },
        { returnDocument: 'after', projection: { _id: 0 } }
      );
      return result ? normalizeInquiry(result) : null;
    },

    async deleteInquiry(id) {
      const result = await inquiries.deleteOne({ id });
      return result.deletedCount > 0;
    },

    async countAdmins() {
      return admins.countDocuments();
    },

    async findAdminByEmail(email) {
      const normalized = String(email || '').trim().toLowerCase();
      if (!normalized) return null;
      const doc = await admins.findOne({ email: normalized }, { projection: { _id: 0 } });
      return doc ? normalizeAdmin(doc, true) : null;
    },

    async findAdminById(id) {
      const doc = await admins.findOne({ id }, { projection: { _id: 0 } });
      return doc ? normalizeAdmin(doc, false) : null;
    },

    async upsertAdmin({ name, email, passwordHash, role = 'admin' }) {
      const normalizedEmail = String(email).trim().toLowerCase();
      const now = new Date().toISOString();
      const existing = await admins.findOne({ email: normalizedEmail }, { projection: { _id: 0 } });
      if (existing) {
        const nextVersion = (Number(existing.tokenVersion) || 1) + 1;
        await admins.updateOne(
          { email: normalizedEmail },
          { $set: { name, passwordHash, role, updatedAt: now }, $inc: { tokenVersion: 1 } }
        );
        return normalizeAdmin({ ...existing, name, role, tokenVersion: nextVersion, updatedAt: now }, false);
      }
      const doc = {
        id: crypto.randomUUID(),
        name,
        email: normalizedEmail,
        passwordHash,
        role,
        tokenVersion: 1,
        lastLoginAt: null,
        createdAt: now,
        updatedAt: now,
      };
      await admins.insertOne({ ...doc });
      return normalizeAdmin(doc, false);
    },

    async updateAdminPassword(id, passwordHash) {
      const now = new Date().toISOString();
      const result = await admins.findOneAndUpdate(
        { id },
        { $set: { passwordHash, updatedAt: now }, $inc: { tokenVersion: 1 } },
        { returnDocument: 'after', projection: { _id: 0 } }
      );
      return result ? normalizeAdmin(result, false) : null;
    },

    async touchAdminLogin(id) {
      await admins.updateOne({ id }, { $set: { lastLoginAt: new Date().toISOString() } });
    },

    async listProjects({ includeUnpublished = false } = {}) {
      const filter = includeUnpublished ? {} : { published: true };
      const docs = await projects
        .find(filter, { projection: { _id: 0 } })
        .sort({ sortOrder: 1, createdAt: 1 })
        .toArray();
      return docs.map(normalizeProject);
    },

    async countProjects() {
      return projects.countDocuments();
    },

    async findProjectById(id) {
      const doc = await projects.findOne({ id }, { projection: { _id: 0 } });
      return doc ? normalizeProject(doc) : null;
    },

    async upsertProject(data) {
      const now = new Date().toISOString();
      const existing = await projects.findOne({ slug: data.slug }, { projection: { _id: 0 } });
      if (existing) {
        const nextDoc = {
          ...existing,
          code: data.code || existing.code,
          name: data.name,
          type: data.type,
          projectType: data.projectType || 'Business Website',
          tagline: data.tagline || '',
          description: data.description,
          url: data.url,
          adminUrl: data.adminUrl || '',
          image: data.image || '',
          stack: data.stack || [],
          color: data.color || 'cafe',
          visual: data.visual || 'cafe',
          features: data.features || [],
          outcome: data.outcome || '',
          sortOrder: data.sortOrder ?? existing.sortOrder ?? 0,
          published: data.published !== false,
          updatedAt: now,
        };
        await projects.updateOne({ slug: data.slug }, { $set: nextDoc });
        return normalizeProject(nextDoc);
      }

      const nextIndex = (await projects.countDocuments()) + 1;
      const code = data.code || String(nextIndex).padStart(2, '0');
      const doc = {
        id: crypto.randomUUID(),
        code,
        slug: data.slug,
        name: data.name,
        type: data.type,
        projectType: data.projectType || 'Business Website',
        tagline: data.tagline || '',
        description: data.description,
        url: data.url,
        adminUrl: data.adminUrl || '',
        image: data.image || '',
        stack: data.stack || [],
        color: data.color || 'cafe',
        visual: data.visual || 'cafe',
        features: data.features || [],
        outcome: data.outcome || '',
        sortOrder: data.sortOrder ?? nextIndex,
        published: data.published !== false,
        createdAt: now,
        updatedAt: now,
      };
      await projects.insertOne({ ...doc });
      return normalizeProject(doc);
    },

    async updateProject(id, patch) {
      const allowed = [
        'code',
        'slug',
        'name',
        'type',
        'projectType',
        'tagline',
        'description',
        'url',
        'adminUrl',
        'image',
        'stack',
        'color',
        'visual',
        'features',
        'outcome',
        'sortOrder',
        'published',
      ];
      const updateFields = { updatedAt: new Date().toISOString() };
      for (const key of allowed) {
        if (Object.prototype.hasOwnProperty.call(patch, key)) {
          updateFields[key] = patch[key];
        }
      }
      const result = await projects.findOneAndUpdate(
        { id },
        { $set: updateFields },
        { returnDocument: 'after', projection: { _id: 0 } }
      );
      return result ? normalizeProject(result) : null;
    },

    async deleteProject(id) {
      const result = await projects.deleteOne({ id });
      return result.deletedCount > 0;
    },

    async close() {
      await client.close();
    },
  };
}
