import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import apiHandler from '../api/index.js';
import { createApp, createServerlessApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { initDatabase } from '../src/db/index.js';
import { ensureSeededAdmin, seedProjects, seedSampleInquiries } from '../src/services/seeder.js';

async function startTestContext(overrides = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shreycraft-backend-test-'));
  const sqlitePath = path.join(tmpDir, 'test.db');

  const config = loadEnv({
    skipDotenv: true,
    NODE_ENV: 'test',
    SQLITE_PATH: sqlitePath,
    MONGODB_URI: '',
    AUTH_SECRET: 'test-auth-secret-0123456789abcdef0123456789abcdef',
    CORS_ORIGIN: 'http://localhost:5173,https://shreycraft.online',
    ADMIN_NAME: 'Shrey Ponkiya',
    ADMIN_EMAIL: 'shreyponkiya@gmail.com',
    ADMIN_PASSWORD: 'TestPassword@2026',
    ...overrides,
  });

  const notifications = [];
  const mailer = {
    enabled: true,
    async notifyNewInquiry(inquiry) {
      notifications.push(inquiry);
      return { sent: true, messageId: `mock-${inquiry.id}` };
    },
    async close() {},
  };

  const db = await initDatabase(config);
  await ensureSeededAdmin(db, config);
  await seedProjects(db);

  const app = createApp({ db, config, mailer });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    tmpDir,
    sqlitePath,
    config,
    db,
    server,
    baseUrl,
    notifications,
    async close({ removeTmp = true } = {}) {
      await new Promise((resolve) => server.close(resolve));
      await db.close();
      if (removeTmp) {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  };
}

function extractSessionCookie(res) {
  const raw = res.headers.get('set-cookie') || '';
  const match = raw.match(/shreycraft_admin_session=([^;]+)/);
  return match ? `shreycraft_admin_session=${match[1]}` : '';
}

test('health, root service info, portfolio data, and CORS headers', async (t) => {
  const ctx = await startTestContext();
  t.after(() => ctx.close());

  const rootRes = await fetch(`${ctx.baseUrl}/`);
  assert.equal(rootRes.status, 200);
  const rootBody = await rootRes.json();
  assert.equal(rootBody.domain, 'shreycraft.online');

  const healthRes = await fetch(`${ctx.baseUrl}/api/health`, {
    headers: { Origin: 'https://shreycraft.online' },
  });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers.get('access-control-allow-origin'), 'https://shreycraft.online');
  assert.equal(healthRes.headers.get('access-control-allow-credentials'), 'true');
  assert.equal(healthRes.headers.get('x-robots-tag'), 'noindex, nofollow');
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.database, 'sqlite');

  const portfolioRes = await fetch(`${ctx.baseUrl}/api/portfolio`);
  assert.equal(portfolioRes.status, 200);
  const portfolio = await portfolioRes.json();
  assert.equal(portfolio.site.domain, 'shreycraft.online');
  assert.equal(portfolio.projects.length, 4);
  assert.equal(portfolio.packages.length, 3);
  assert.equal(portfolio.faqs.length, 5);
});

test('full auth, inquiry lifecycle, stats, CSV export, password rotation, and persistence', async (t) => {
  const ctx = await startTestContext();

  // 1. Unauthenticated access checks
  const meLoggedOut = await fetch(`${ctx.baseUrl}/api/auth/me`).then((r) => r.json());
  assert.equal(meLoggedOut.authenticated, false);
  assert.equal(meLoggedOut.admin, null);

  const listUnauth = await fetch(`${ctx.baseUrl}/api/inquiries`);
  assert.equal(listUnauth.status, 401);

  // 2. Public inquiry creation + mailer trigger + validation
  const invalidRes = await fetch(`${ctx.baseUrl}/api/inquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '', email: 'bad', message: '' }),
  });
  assert.equal(invalidRes.status, 400);

  const createRes = await fetch(`${ctx.baseUrl}/api/inquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Rohan Mehta',
      email: 'rohan@example.com',
      phone: '+91 98765 43210',
      projectType: 'Admin Dashboard',
      message: 'Need a custom inventory and order management dashboard.',
    }),
  });
  assert.equal(createRes.status, 201);
  const { inquiry: created } = await createRes.json();
  assert.equal(created.status, 'New');
  assert.equal(ctx.notifications.length, 1);
  assert.equal(ctx.notifications[0].id, created.id);

  // Honeypot spam silently accepted without DB insert
  const spamRes = await fetch(`${ctx.baseUrl}/api/inquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Spam Bot',
      email: 'spam@example.com',
      message: 'Spam message',
      website: 'https://spam.example',
    }),
  });
  assert.equal(spamRes.status, 201);
  assert.equal(await ctx.db.countInquiries(), 1);

  // 3. Wrong login returns 401, valid login returns HttpOnly cookie + token
  const wrongLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'shreyponkiya@gmail.com', password: 'WrongPassword' }),
  });
  assert.equal(wrongLogin.status, 401);

  const loginRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'shreyponkiya@gmail.com', password: 'TestPassword@2026' }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = extractSessionCookie(loginRes);
  assert.ok(cookie.startsWith('shreycraft_admin_session='));
  const loginBody = await loginRes.json();
  assert.equal(loginBody.authenticated, true);
  assert.equal(loginBody.admin.email, 'shreyponkiya@gmail.com');
  assert.ok(loginBody.token);

  // 4. Seed sample inquiries idempotently (skipped since 1 exists; test on clean helper later)
  const sampleResult = await seedSampleInquiries(ctx.db);
  assert.equal(sampleResult.skipped, true);

  // 5. Protected list, stats, update, CSV export
  const listRes = await fetch(`${ctx.baseUrl}/api/inquiries?status=New&q=Rohan`, {
    headers: { Cookie: cookie },
  });
  assert.equal(listRes.status, 200);
  const listBody = await listRes.json();
  assert.equal(listBody.inquiries.length, 1);
  assert.equal(listBody.counts.New, 1);

  const patchRes = await fetch(`${ctx.baseUrl}/api/inquiries/${created.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ status: 'Replied', adminNotes: 'Sent initial estimate.' }),
  });
  assert.equal(patchRes.status, 200);
  const patched = await patchRes.json();
  assert.equal(patched.inquiry.status, 'Replied');
  assert.equal(patched.inquiry.adminNotes, 'Sent initial estimate.');

  const statsRes = await fetch(`${ctx.baseUrl}/api/inquiries/stats`, {
    headers: { Authorization: `Bearer ${loginBody.token}` },
  });
  assert.equal(statsRes.status, 200);
  const stats = await statsRes.json();
  assert.equal(stats.total, 1);
  assert.equal(stats.counts.Replied, 1);

  const exportRes = await fetch(`${ctx.baseUrl}/api/inquiries/export`, {
    headers: { Cookie: cookie },
  });
  assert.equal(exportRes.status, 200);
  assert.match(exportRes.headers.get('content-type'), /text\/csv/);
  const csv = await exportRes.text();
  assert.match(csv, /Rohan Mehta/);
  assert.match(csv, /Sent initial estimate\./);

  // 6. Restart DB/server & verify session cookie + state persist across restarts
  const sqlitePath = ctx.sqlitePath;
  const tmpDir = ctx.tmpDir;
  await ctx.close({ removeTmp: false });

  const cfg2 = loadEnv({
    skipDotenv: true,
    NODE_ENV: 'test',
    SQLITE_PATH: sqlitePath,
    MONGODB_URI: '',
    AUTH_SECRET: 'test-auth-secret-0123456789abcdef0123456789abcdef',
    ADMIN_PASSWORD: 'TestPassword@2026',
  });
  const db2 = await initDatabase(cfg2);
  const app2 = createApp({ db: db2, config: cfg2 });
  const server2 = await new Promise((resolve) => {
    const s = app2.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(async () => {
    await new Promise((resolve) => server2.close(resolve));
    await db2.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
  const baseUrl2 = `http://127.0.0.1:${server2.address().port}`;

  const meAfterRestart = await fetch(`${baseUrl2}/api/auth/me`, {
    headers: { Cookie: cookie },
  }).then((r) => r.json());
  assert.equal(meAfterRestart.authenticated, true);

  // 7. Password rotation revokes old cookie/token and issues a fresh valid one
  const changePwRes = await fetch(`${baseUrl2}/api/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({
      currentPassword: 'TestPassword@2026',
      newPassword: 'UpdatedPassword@2026',
    }),
  });
  assert.equal(changePwRes.status, 200);
  const newCookie = extractSessionCookie(changePwRes);

  const oldTokenRejected = await fetch(`${baseUrl2}/api/inquiries`, {
    headers: { Cookie: cookie },
  });
  assert.equal(oldTokenRejected.status, 401);

  const newTokenWorks = await fetch(`${baseUrl2}/api/inquiries`, {
    headers: { Cookie: newCookie },
  });
  assert.equal(newTokenWorks.status, 200);

  // 8. Delete inquiry & verify 404 afterwards
  const delRes = await fetch(`${baseUrl2}/api/inquiries/${created.id}`, {
    method: 'DELETE',
    headers: { Cookie: newCookie },
  });
  assert.equal(delRes.status, 200);

  const afterDel = await fetch(`${baseUrl2}/api/inquiries/${created.id}`, {
    headers: { Cookie: newCookie },
  });
  assert.equal(afterDel.status, 404);

  // 9. Logout clears cookie
  const logoutRes = await fetch(`${baseUrl2}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: newCookie },
  });
  assert.equal(logoutRes.status, 200);
  assert.match(logoutRes.headers.get('set-cookie'), /Max-Age=0/);
});

test('admin login rate limiter blocks brute force attempts after 12 failures', async (t) => {
  const ctx = await startTestContext();
  t.after(() => ctx.close());

  for (let i = 0; i < 12; i += 1) {
    const res = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'shreyponkiya@gmail.com', password: `wrong-${i}` }),
    });
    assert.equal(res.status, 401);
  }

  const locked = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'shreyponkiya@gmail.com', password: 'TestPassword@2026' }),
  });
  assert.equal(locked.status, 429);
  assert.ok(locked.headers.get('retry-after'));
});

test('projects CMS CRUD endpoints create, update, and delete showcase projects', async (t) => {
  const ctx = await startTestContext();
  t.after(() => ctx.close());

  const loginRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'shreyponkiya@gmail.com', password: 'TestPassword@2026' }),
  });
  const { token } = await loginRes.json();

  const createProj = await fetch(`${ctx.baseUrl}/api/projects`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      name: 'Pulse Analytics',
      type: 'SaaS Dashboard',
      projectType: 'Admin Dashboard',
      tagline: 'Real-time operational telemetry.',
      description: 'Custom analytics dashboard built with React and Node.js.',
      url: 'https://shreycraft.online',
      stack: ['React', 'Node.js', 'SQLite'],
      features: ['Live KPI metrics', 'Role-based access'],
      sortOrder: 5,
    }),
  });
  assert.equal(createProj.status, 201);
  const { project } = await createProj.json();
  assert.equal(project.slug, 'pulse-analytics');

  const patchProj = await fetch(`${ctx.baseUrl}/api/projects/${project.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ published: false, tagline: 'Updated tagline' }),
  });
  assert.equal(patchProj.status, 200);
  const { project: updatedProj } = await patchProj.json();
  assert.equal(updatedProj.published, false);
  assert.equal(updatedProj.tagline, 'Updated tagline');

  // Public list hides unpublished project; admin with ?includeUnpublished=true sees all 5
  const publicList = await fetch(`${ctx.baseUrl}/api/projects`).then((r) => r.json());
  assert.equal(publicList.projects.length, 4);

  const adminList = await fetch(`${ctx.baseUrl}/api/projects?includeUnpublished=true`, {
    headers: { Authorization: `Bearer ${token}` },
  }).then((r) => r.json());
  assert.equal(adminList.projects.length, 5);

  const delProj = await fetch(`${ctx.baseUrl}/api/projects/${project.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(delProj.status, 200);
});

test('cross-origin HTTPS requests receive SameSite=None; Secure cookies and malformed JSON returns 400', async (t) => {
  const ctx = await startTestContext();
  t.after(() => ctx.close());

  const badJsonRes = await fetch(`${ctx.baseUrl}/api/inquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"name": ',
  });
  assert.equal(badJsonRes.status, 400);
  const badJsonBody = await badJsonRes.json();
  assert.equal(badJsonBody.error, 'Invalid JSON payload.');

  const notFoundRes = await fetch(`${ctx.baseUrl}/api/does-not-exist`);
  assert.equal(notFoundRes.status, 404);

  const httpsLogin = await fetch(`${ctx.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'https://shreycraft.online',
      Host: 'api.shreycraft.online',
      'X-Forwarded-Proto': 'https',
    },
    body: JSON.stringify({ email: 'shreyponkiya@gmail.com', password: 'TestPassword@2026' }),
  });
  assert.equal(httpsLogin.status, 200);
  const setCookie = httpsLogin.headers.get('set-cookie') || '';
  assert.match(setCookie, /SameSite=None/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /HttpOnly/);
});

test('optional FRONTEND_DIST_DIR serves SPA routes and protects /admin from indexing', async (t) => {
  const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shreycraft-dist-'));
  fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><html><body>SHREYCRAFT SPA</body></html>');
  const ctx = await startTestContext({ FRONTEND_DIST_DIR: distDir });
  t.after(async () => {
    await ctx.close();
    fs.rmSync(distDir, { recursive: true, force: true });
  });

  const homeRes = await fetch(`${ctx.baseUrl}/`);
  assert.equal(homeRes.status, 200);
  assert.match(await homeRes.text(), /SHREYCRAFT SPA/);

  const adminRes = await fetch(`${ctx.baseUrl}/admin`);
  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.match(await adminRes.text(), /SHREYCRAFT SPA/);

  const healthRes = await fetch(`${ctx.baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  assert.equal((await healthRes.json()).ok, true);
});

test('Vercel serverless handler lazily initializes DB, seeds admin/projects, and handles requests', async (t) => {
  assert.equal(typeof apiHandler, 'function');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shreycraft-serverless-test-'));
  const sqlitePath = path.join(tmpDir, 'serverless.db');
  const serverlessApp = createServerlessApp(() =>
    loadEnv({
      skipDotenv: true,
      NODE_ENV: 'production',
      SQLITE_PATH: sqlitePath,
      MONGODB_URI: '',
      AUTH_SECRET: 'serverless-test-secret-0123456789abcdef',
      ADMIN_NAME: 'Shrey Ponkiya',
      ADMIN_EMAIL: 'shreyponkiya@gmail.com',
      ADMIN_PASSWORD: 'ServerlessPassword@2026',
    })
  );

  const server = http.createServer(serverlessApp);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await serverlessApp.closeRuntime();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const [healthRes, portfolioRes] = await Promise.all([
    fetch(`${baseUrl}/api/health`),
    fetch(`${baseUrl}/api/portfolio`),
  ]);
  assert.equal(healthRes.status, 200);
  assert.equal((await healthRes.json()).ok, true);
  assert.equal(portfolioRes.status, 200);
  assert.equal((await portfolioRes.json()).projects.length, 4);

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'shreyponkiya@gmail.com',
      password: 'ServerlessPassword@2026',
    }),
  });
  assert.equal(loginRes.status, 200);
  assert.equal((await loginRes.json()).authenticated, true);
});
