import crypto from 'crypto';
import { Site } from '../models/Site.js';
import { Page } from '../models/Page.js';
import { FormSubmission } from '../models/FormSubmission.js';
import { CloneJob } from '../models/CloneJob.js';
import { AppError } from '../middleware/error.js';
import { logAudit } from '../utils/audit.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';

const ALLOWED_SETTINGS_KEYS = [
  'logoMediaId',
  'faviconMediaId',
  'analyticsId',
  'customHeadHtml',
  'cookieBannerText',
  'maintenanceMode',
  'thirdPartyScripts'
];

export async function listSites(req, res) {
  const filter =
    req.user.role === 'superadmin' ? {} : { _id: { $in: req.user.siteIds } };
  const sites = await Site.find(filter).sort({ createdAt: -1 }).lean();

  const enriched = await Promise.all(
    sites.map(async (site) => {
      const [pageCount, unreadMessages, latestJob] = await Promise.all([
        Page.countDocuments({ siteId: site._id, deletedAt: null }),
        FormSubmission.countDocuments({ siteId: site._id, status: 'new' }),
        CloneJob.findOne({ siteId: site._id }).sort({ createdAt: -1 }).select('averageSimilarity status').lean()
      ]);
      return {
        ...site,
        pageCount,
        unreadMessages,
        fidelityScore: latestJob?.averageSimilarity ?? null
      };
    })
  );

  res.json({ sites: enriched });
}

export async function createSite(req, res) {
  const { name, domain, sourceUrl } = req.body;
  const cleanDomain = domain.toLowerCase().trim();
  const existing = await Site.findOne({ domain: cleanDomain });
  if (existing) {
    throw new AppError('A website with this domain already exists', 409, 'DOMAIN_EXISTS');
  }

  const site = await Site.create({
    name,
    domain: cleanDomain,
    sourceUrl: sourceUrl || '',
    status: 'ready',
    ownerId: req.user._id,
    previewToken: crypto.randomBytes(16).toString('hex')
  });

  if (req.user.role !== 'superadmin') {
    req.user.siteIds.push(site._id);
    await req.user.save();
  }

  await logAudit({
    userId: req.user._id,
    siteId: site._id,
    action: 'site.create',
    entityType: 'site',
    entityId: site._id,
    ip: req.ip
  });

  res.status(201).json({ site });
}

export async function getSite(req, res) {
  const site = await Site.findById(req.params.id).lean();
  if (!site) {
    throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');
  }
  const [pageCount, unreadMessages, latestJob] = await Promise.all([
    Page.countDocuments({ siteId: site._id, deletedAt: null }),
    FormSubmission.countDocuments({ siteId: site._id, status: 'new' }),
    CloneJob.findOne({ siteId: site._id }).sort({ createdAt: -1 }).lean()
  ]);

  res.json({
    site: {
      ...site,
      pageCount,
      unreadMessages,
      latestJob
    }
  });
}

export async function updateSite(req, res) {
  const site = await Site.findById(req.params.id);
  if (!site) {
    throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');
  }

  const { name, domain, settings } = req.body;
  if (name) site.name = name;
  if (domain) site.domain = domain.toLowerCase().trim();
  if (settings) {
    // Only superadmin (or users with SITES_SETTINGS_HEAD) can edit customHeadHtml
    if (settings.customHeadHtml !== undefined && !hasPermission(req.user, PERMISSIONS.SITES_SETTINGS_HEAD)) {
      throw new AppError('Only superadmins can edit custom head code', 403, 'FORBIDDEN');
    }
    const sanitizedSettings = {};
    for (const key of ALLOWED_SETTINGS_KEYS) {
      if (settings[key] !== undefined) {
        sanitizedSettings[key] = settings[key];
      }
    }
    site.settings = { ...site.settings.toObject(), ...sanitizedSettings };
  }

  await site.save();
  await logAudit({
    userId: req.user._id,
    siteId: site._id,
    action: 'site.update',
    entityType: 'site',
    entityId: site._id,
    ip: req.ip
  });

  res.json({ site });
}

export async function deleteSite(req, res) {
  const site = await Site.findByIdAndDelete(req.params.id);
  if (!site) {
    throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');
  }
  await logAudit({
    userId: req.user._id,
    siteId: site._id,
    action: 'site.delete',
    entityType: 'site',
    entityId: site._id,
    ip: req.ip
  });
  res.json({ message: 'Website deleted' });
}
