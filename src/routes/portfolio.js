import { Router } from 'express';
import {
  CONTACT_STATUSES,
  FAQ_ITEMS,
  PROJECT_TYPES,
  SERVICE_PACKAGES,
  SITE_INFO,
} from '../data/portfolioDefaults.js';
import { resolveAuthenticatedAdmin } from '../middleware/auth.js';
import { validateProjectPayload } from '../utils/validation.js';

/**
 * Creates public portfolio metadata routes and admin project CMS routes.
 */
export function createPortfolioRouter({ db, config, requireAdmin }) {
  const router = Router();

  router.get('/portfolio', async (_req, res) => {
    const projects = await db.listProjects({ includeUnpublished: false });
    return res.json({
      site: SITE_INFO,
      projectTypes: PROJECT_TYPES,
      statuses: CONTACT_STATUSES,
      projects,
      packages: SERVICE_PACKAGES,
      faqs: FAQ_ITEMS,
    });
  });

  router.get('/projects', async (req, res) => {
    const wantUnpublished = String(req.query.includeUnpublished || '').toLowerCase() === 'true';
    let includeUnpublished = false;
    if (wantUnpublished) {
      const admin = await resolveAuthenticatedAdmin(req, db, config);
      includeUnpublished = Boolean(admin);
    }
    const projects = await db.listProjects({ includeUnpublished });
    return res.json({ projects });
  });

  router.post('/projects', requireAdmin, async (req, res) => {
    const { data, error } = validateProjectPayload(req.body, { partial: false });
    if (error) {
      return res.status(400).json({ error });
    }
    const project = await db.upsertProject(data);
    return res.status(201).json({ project });
  });

  router.patch('/projects/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }
    const { data, error } = validateProjectPayload(req.body, { partial: true });
    if (error) {
      return res.status(400).json({ error });
    }
    const project = await db.updateProject(id, data);
    if (!project) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    return res.json({ project });
  });

  router.delete('/projects/:id', requireAdmin, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return res.status(400).json({ error: 'Invalid project ID.' });
    }
    const deleted = await db.deleteProject(id);
    if (!deleted) {
      return res.status(404).json({ error: 'Project not found.' });
    }
    return res.json({ ok: true, id });
  });

  return router;
}
