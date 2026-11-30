import assert from 'node:assert/strict';
import test from 'node:test';
import { loadEnv } from '../src/config/env.js';
import {
  hashPassword,
  parseCookies,
  signAdminToken,
  verifyAdminToken,
  verifyPassword,
} from '../src/utils/auth.js';
import {
  escapeCsvCell,
  validateChangePasswordPayload,
  validateInquiryPayload,
  validateInquiryUpdatePayload,
  validateProjectPayload,
} from '../src/utils/validation.js';

test('hashPassword and verifyPassword support salted scrypt verification', () => {
  const hashA = hashPassword('SuperSecret#2026');
  const hashB = hashPassword('SuperSecret#2026');
  assert.notEqual(hashA, hashB);
  assert.equal(verifyPassword('SuperSecret#2026', hashA), true);
  assert.equal(verifyPassword('WrongPassword', hashA), false);
  assert.equal(verifyPassword('', hashA), false);
  assert.equal(verifyPassword('SuperSecret#2026', 'malformed'), false);
});

test('signAdminToken and verifyAdminToken verify claims and reject tampering', () => {
  const cfg = loadEnv({ skipDotenv: true, AUTH_SECRET: 'test-secret-123456', AUTH_TOKEN_TTL_HOURS: '2' });
  const token = signAdminToken(
    { id: 'admin-1', email: 'shreyponkiya@gmail.com', name: 'Shrey Ponkiya', role: 'admin', tokenVersion: 3 },
    cfg
  );
  const claims = verifyAdminToken(token, cfg);
  assert.equal(claims.sub, 'admin-1');
  assert.equal(claims.tv, 3);
  assert.equal(claims.iss, 'shreycraft-backend');

  const tampered = `${token.slice(0, -4)}abcd`;
  assert.equal(verifyAdminToken(tampered, cfg), null);

  const otherCfg = loadEnv({ skipDotenv: true, AUTH_SECRET: 'other-secret-999999' });
  assert.equal(verifyAdminToken(token, otherCfg), null);
});

test('parseCookies handles URL-encoded values and malformed fragments safely', () => {
  const parsed = parseCookies('a=1; shreycraft_admin_session=hello%20world; bad=%E0%A4%A; empty=');
  assert.equal(parsed.a, '1');
  assert.equal(parsed.shreycraft_admin_session, 'hello world');
  assert.equal(parsed.bad, '%E0%A4%A');
  assert.equal(parsed.empty, '');
});

test('validateInquiryPayload sanitizes control chars and traps honeypot spam', () => {
  const clean = validateInquiryPayload({
    name: '  Rohan\u0007   Mehta ',
    email: 'ROHAN@Example.com',
    phone: ' +91 98765  43210 ',
    projectType: 'Admin Dashboard',
    message: 'Line 1\r\nLine 2\u0000',
  });
  assert.equal(clean.error, undefined);
  assert.equal(clean.spam, undefined);
  assert.deepEqual(clean.data, {
    name: 'Rohan Mehta',
    email: 'rohan@example.com',
    phone: '+91 98765 43210',
    projectType: 'Admin Dashboard',
    message: 'Line 1\nLine 2',
    source: 'portfolio-contact-form',
  });

  const spam = validateInquiryPayload({
    name: 'Bot',
    email: 'bot@spam.example',
    message: 'Buy crypto',
    _gotcha: 'http://spam.example',
  });
  assert.equal(spam.spam, true);

  const badEmail = validateInquiryPayload({
    name: 'Asha',
    email: 'not-an-email',
    message: 'Hello',
  });
  assert.match(badEmail.error, /valid email/i);
});

test('validateInquiryUpdatePayload and validateChangePasswordPayload enforce constraints', () => {
  assert.ok(validateInquiryUpdatePayload({ status: 'Unknown' }).error);
  assert.deepEqual(
    validateInquiryUpdatePayload({ status: 'Reviewed', adminNotes: 'Sent quote' }).data,
    { status: 'Reviewed', adminNotes: 'Sent quote' }
  );

  assert.ok(
    validateChangePasswordPayload({ currentPassword: 'old', newPassword: 'short' }).error
  );
  assert.ok(
    validateChangePasswordPayload({ currentPassword: 'SamePassword1!', newPassword: 'SamePassword1!' }).error
  );
  assert.deepEqual(
    validateChangePasswordPayload({ currentPassword: 'OldPassword1!', newPassword: 'NewPassword2!' }).data,
    { currentPassword: 'OldPassword1!', newPassword: 'NewPassword2!' }
  );
});

test('validateProjectPayload validates URLs and defaults', () => {
  const invalid = validateProjectPayload({
    name: 'Bad URL',
    type: 'SaaS',
    description: 'Desc',
    url: 'javascript:alert(1)',
  });
  assert.match(invalid.error, /Valid live project URL/i);

  const valid = validateProjectPayload({
    name: 'Studio Pulse',
    type: 'SaaS Dashboard',
    description: 'Analytics dashboard concept',
    url: 'https://shreycraft.online',
    stack: ['React', 'Node.js'],
  });
  assert.equal(valid.error, undefined);
  assert.equal(valid.data.slug, 'studio-pulse');
  assert.deepEqual(valid.data.stack, ['React', 'Node.js']);
});

test('escapeCsvCell neutralizes spreadsheet formula prefixes and quotes embedded quotes', () => {
  assert.equal(escapeCsvCell('=cmd|calc'), `"'=cmd|calc"`);
  assert.equal(escapeCsvCell('+1+1'), `"'+1+1"`);
  assert.equal(escapeCsvCell('Hello "World"'), `"Hello ""World"""`);
});

test('loadEnv rejects invalid PORT values', () => {
  assert.throws(
    () => loadEnv({ skipDotenv: true, PORT: '99999' }),
    /Invalid PORT/
  );
});
