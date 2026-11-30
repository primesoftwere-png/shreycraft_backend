import { pathToFileURL } from 'node:url';
import { env } from '../config/env.js';
import { initDatabase } from '../db/index.js';
import { seedAdmin, seedProjects, seedSampleInquiries } from '../services/seeder.js';

async function runCli() {
  const args = new Set(process.argv.slice(2));
  const withInquiries = args.has('--with-inquiries') || args.has('--inquiries');
  const forceProjects = args.has('--force-projects');

  const db = await initDatabase(env);
  try {
    const admin = await seedAdmin(db, env);
    console.log(`Admin seeded: ${admin.name} <${admin.email}> [db: ${db.engine}]`);

    const projectResult = await seedProjects(db, { force: forceProjects });
    if (projectResult.skipped) {
      console.log(`Projects already present (${projectResult.existingCount}).`);
    } else {
      console.log(`Seeded ${projectResult.projects.length} portfolio projects.`);
    }

    if (withInquiries) {
      const inquiryResult = await seedSampleInquiries(db);
      if (inquiryResult.skipped) {
        console.log(`Skipped sample inquiries: ${inquiryResult.existingCount} already exist.`);
      } else {
        console.log(`Seeded ${inquiryResult.created.length} sample inquiries.`);
      }
    }
  } finally {
    await db.close();
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  runCli().catch((err) => {
    console.error('Seeder failed:', err.message || err);
    process.exit(1);
  });
}
