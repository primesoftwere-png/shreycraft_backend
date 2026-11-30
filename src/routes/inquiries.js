import { Router } from 'express';
import { CONTACT_STATUSES } from '../data/portfolioDefaults.js';
import { createRateLimiter } from '../utils/rateLimit.js';
import {
  escapeCsvCell,
  validateInquiryPayload,
  validateInquiryUpdatePayload,
} from '../utils/validation.js';

function parseOptionalInt(raw, { min = 0, max = 200 } = {}) {
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

function parseStatusFilter(raw) {
  const status = typeof raw === 'string' && raw.trim() ? raw.trim() : 'All';
  if (status !== 'All' && !CONTACT_STATUSES.includes(status)) {
    return { error: `Status filter must be All or one of: ${CONTACT_STATUSES.join(', ')}.` };
  }
  return { status };
}

/**
 * Creates public contact submission and protected admin inquiry management routes.
 */
export function createInquiriesRouter({ db, mailer, requireAdmin }) {
  const router = Router();

  const submitLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: 'Too many inquiries submitted from this address. Please try again shortly.',
  });

  router.post('/', submitLimiter, async (req, res) => {
    const { data, error, spam } = validateInquiryPayload(req.body);
    if (spam) {
      return res.status(201).json({
        inquiry: {
          id: 'accepted',
          name: 'Visitor',
          email: '',
          phone: '',
          projectType: 'Business Website',
          message: '',
          status: 'New',
          adminNotes: '',
          source: 'portfolio-contact-form',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });
    }
    if (error) {
      return res.status(400).json({ error });
    }

    const inquiry = await db.createInquiry(data);
    if (mailer && mailer.enabled) {
      void mailer.notifyNewInquiry(inquiry);
    }

    return res.status(201).json({ inquiry });
  });

  router.get('/', requireAdmin, async (req, res) => {
    const { status, error: statusError } = parseStatusFilter(req.query.status);
    if (statusError) {
      return res.status(400).json({ error: statusError });
    }

    const limit = parseOptionalInt(req.query.limit, { min: 1, max: 200 });
    const offset = parseOptionalInt(req.query.offset, { min: 0, max: 100000 });
    if (limit === null || offset === null) {
      return res.status(400).json({ error: 'Invalid limit or offset query parameter.' });
    }

    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const [inquiries, stats] = await Promise.all([
      db.listInquiries({ status, search, limit, offset }),
      db.getInquiryStats(),
    ]);

    return res.json({
      inquiries,
      total: stats.total,
      counts: stats.counts,
      database: db.engine,
    });
  });

  router.get('/stats', requireAdmin, async (_req, res) => {
    const stats = await db.getInquiryStats();
    return res.json({ ...stats, database: db.engine });
  });

  router.get('/export', requireAdmin, async (req, res) => {
    const { status, error: statusError } = parseStatusFilter(req.query.status);
    if (statusError) {
      return res.status(400).json({ error: statusError });
    }
    const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const inquiries = await db.listInquiries({ status, search });

    const headers = [
      'ID',
      'Date',
      'Status',
      'Name',
      'Email',
      'Phone',
      'Project Type',
      'Message',
      'Admin Notes',
    ];
    const rows = inquiries.map((item) => [
      item.id,
      item.createdAt,
      item.status,
      item.name,
      item.email,
      item.phone,
      item.projectType,
      item.message,
      item.adminNotes,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const dateStamp = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="shreycraft-inquiries-${dateStamp}.csv"`);
    return res.send(csv);
  });

  router.get('/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    const inquiry = id ? await db.findInquiryById(id) : null;
    if (!inquiry) {
      return res.status(404).json({ error: 'Inquiry not found.' });
    }
    return res.json({ inquiry });
  });

  router.patch('/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Invalid inquiry ID.' });
    }

    const { data, error } = validateInquiryUpdatePayload(req.body);
    if (error) {
      return res.status(400).json({ error });
    }

    const inquiry = await db.updateInquiry(id, data);
    if (!inquiry) {
      return res.status(404).json({ error: 'Inquiry not found.' });
    }
    return res.json({ inquiry });
  });

  router.delete('/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Invalid inquiry ID.' });
    }
    const deleted = await db.deleteInquiry(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Inquiry not found.' });
    }
    return res.json({ ok: true, id });
  });

  return router;
}
