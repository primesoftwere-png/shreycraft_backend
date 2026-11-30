import { env as defaultEnv } from '../config/env.js';
import { DEFAULT_PROJECTS } from '../data/portfolioDefaults.js';
import { hashPassword } from '../utils/auth.js';

export const SAMPLE_INQUIRIES = Object.freeze([
  {
    name: 'Aarav Patel',
    email: 'aarav@velvetroast.in',
    phone: '+91 98250 11223',
    projectType: 'Business Website',
    message:
      'Looking for a warm editorial website for our specialty coffee shop with online table booking and menu discovery.',
  },
  {
    name: 'Neha Desai',
    email: 'neha@eduspark.co',
    phone: '+91 98790 44556',
    projectType: 'Admin Dashboard',
    message:
      'We need a student enquiry portal and admin panel to manage course batches, fees, and admissions.',
  },
  {
    name: 'Kabir Shah',
    email: 'kabir@nordiksupply.com',
    phone: '+91 99099 77889',
    projectType: 'Full-Stack Web App',
    message:
      'Interested in a B2B wholesale catalogue with bulk quote requests and order tracking dashboard.',
  },
]);

/**
 * Upserts the configured administrator account from environment settings.
 */
export async function seedAdmin(db, config = defaultEnv) {
  if (!config.ADMIN_PASSWORD) {
    throw new Error(
      'ADMIN_PASSWORD is missing. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env before running the seeder.'
    );
  }
  const passwordHash = hashPassword(config.ADMIN_PASSWORD);
  return db.upsertAdmin({
    name: config.ADMIN_NAME,
    email: config.ADMIN_EMAIL,
    passwordHash,
    role: 'admin',
  });
}

/**
 * Ensures at least one administrator account exists when the server starts.
 */
export async function ensureSeededAdmin(db, config = defaultEnv) {
  const totalAdmins = await db.countAdmins();
  if (totalAdmins > 0) return null;
  if (!config.ADMIN_PASSWORD) {
    console.warn('No admin account found in database and ADMIN_PASSWORD is not set in .env.');
    return null;
  }
  const admin = await seedAdmin(db, config);
  console.log(`Seeded initial admin user: ${admin.email} [db: ${db.engine}]`);
  return admin;
}

/**
 * Seeds the default SHREYCRAFT portfolio showcase projects when missing or forced.
 */
export async function seedProjects(db, { force = false } = {}) {
  const existingCount = await db.countProjects();
  if (!force && existingCount > 0) {
    return { skipped: true, existingCount, projects: [] };
  }
  const seeded = [];
  for (const item of DEFAULT_PROJECTS) {
    seeded.push(await db.upsertProject(item));
  }
  return { skipped: false, existingCount, projects: seeded };
}

/**
 * Seeds sample project inquiries when the inquiries store is empty.
 */
export async function seedSampleInquiries(db) {
  const existingCount = await db.countInquiries();
  if (existingCount > 0) {
    return { skipped: true, existingCount, created: [] };
  }
  const created = [];
  for (const item of SAMPLE_INQUIRIES) {
    created.push(await db.createInquiry(item));
  }
  return { skipped: false, existingCount: 0, created };
}
