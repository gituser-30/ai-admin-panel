import crypto from 'crypto';
import mongoose from 'mongoose';
import { Site } from '../models/Site.js';
import { Page } from '../models/Page.js';
import { Collection } from '../models/Collection.js';
import { Media } from '../models/Media.js';
import { FormDef } from '../models/FormDef.js';
import { FormSubmission } from '../models/FormSubmission.js';
import { CloneJob } from '../models/CloneJob.js';
import { ApprovalRequest } from '../models/ApprovalRequest.js';
import { AppError } from '../middleware/error.js';
import { logAudit } from '../utils/audit.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { validateAnalyticsId, validateDomain, validateGtmId, validateOrganization, validateSiteVerification, cleanPlain } from '../services/security/validators.js';
import { getUserDepartmentScope } from '../middleware/permissions.js';

const ALLOWED_SETTINGS_KEYS = [
  'logoMediaId',
  'faviconMediaId',
  'analyticsId',
  'gtmId',
  'googleSiteVerification',
  'organization',
  'customHeadHtml',
  'cookieBannerText',
  'maintenanceMode',
  'thirdPartyScripts'
];

export async function listSites(req, res) {
  const filter =
    req.user.role === 'superadmin' ? {} : { _id: { $in: req.user.siteIds } };
  const sites = await Site.find(filter).sort({ createdAt: -1 }).lean();
  const canPreview = hasPermission(req.user, PERMISSIONS.PAGES_UPDATE);

  const enriched = await Promise.all(
    sites.map(async (site) => {
      const [pageCount, unreadMessages, latestJob] = await Promise.all([
        Page.countDocuments({ siteId: site._id, deletedAt: null }),
        FormSubmission.countDocuments({ siteId: site._id, status: 'new' }),
        CloneJob.findOne({ siteId: site._id }).sort({ createdAt: -1 }).select('averageSimilarity status').lean()
      ]);
      if (!canPreview) delete site.previewToken;
      if (site.settings && !hasPermission(req.user, PERMISSIONS.SITES_SETTINGS_HEAD)) delete site.settings.customHeadHtml;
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
  const cleanDomain = validateDomain(domain);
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

  if (!hasPermission(req.user, PERMISSIONS.PAGES_UPDATE)) delete site.previewToken;
  if (site.settings && !hasPermission(req.user, PERMISSIONS.SITES_SETTINGS_HEAD)) {
    delete site.settings.customHeadHtml;
  }
  res.json({
    site: {
      ...site,
      pageCount,
      unreadMessages,
      latestJob
    }
  });
}

export async function getDashboardStats(req, res) {
  const siteId = req.params.id;
  const deptScope = getUserDepartmentScope(req.user);
  const deptFilter = deptScope !== null ? { departmentId: { $in: deptScope } } : {};

  const pageBaseFilter = { siteId, deletedAt: null, ...deptFilter };

  const [
    totalPages,
    publishedCount,
    collectionsCount,
    mediaCount,
    formsCount,
    unreadMessages,
    recentPages,
    pendingApprovals
  ] = await Promise.all([
    Page.countDocuments(pageBaseFilter),
    Page.countDocuments({ ...pageBaseFilter, status: 'published' }),
    Collection.countDocuments({ siteId, ...deptFilter }),
    Media.countDocuments({ siteId, ...deptFilter }),
    FormDef.countDocuments({ siteId, ...deptFilter }),
    hasPermission(req.user, PERMISSIONS.FORMS_SUBMISSIONS_READ) && deptScope === null
      ? FormSubmission.countDocuments({ siteId, status: 'new' })
      : Promise.resolve(0),
    Page.find(pageBaseFilter)
      .sort({ updatedAt: -1 })
      .limit(3)
      .select('title path status updatedAt')
      .lean(),
    hasPermission(req.user, PERMISSIONS.PAGES_APPROVE)
      ? ApprovalRequest.find({ siteId, status: 'pending', ...deptFilter })
        .sort({ createdAt: -1 })
        .limit(5)
        .populate('entityId', 'title')
        .populate('requestedBy', 'name')
        .lean()
      : Promise.resolve([])
  ]);

  res.json({
    totalPages,
    publishedCount,
    draftCount: Math.max(0, totalPages - publishedCount),
    collectionsCount,
    mediaCount,
    formsCount,
    unreadMessages,
    recentPages,
    pendingApprovals
  });
}

export async function updateSite(req, res) {
  const site = await Site.findById(req.params.id);
  if (!site) {
    throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');
  }

  const { name, domain, settings } = req.body;
  if (name) site.name = name;
  if (domain) site.domain = validateDomain(domain);
  if (settings) {
    // Only superadmin (or users with SITES_SETTINGS_HEAD) can edit customHeadHtml
    if (settings.customHeadHtml !== undefined && !hasPermission(req.user, PERMISSIONS.SITES_SETTINGS_HEAD)) {
      throw new AppError('Only superadmins can edit custom head code', 403, 'FORBIDDEN');
    }
    // Third-party scripts run on every page: same gate as custom head code
    if (settings.thirdPartyScripts !== undefined && !hasPermission(req.user, PERMISSIONS.SITES_SETTINGS_HEAD)) {
      throw new AppError('Only superadmins can edit third-party scripts', 403, 'FORBIDDEN');
    }
    const sanitizedSettings = {};
    for (const key of ALLOWED_SETTINGS_KEYS) {
      if (settings[key] !== undefined) {
        sanitizedSettings[key] = settings[key];
      }
    }
    if (sanitizedSettings.analyticsId !== undefined) {
      sanitizedSettings.analyticsId = validateAnalyticsId(sanitizedSettings.analyticsId);
    }
    if (sanitizedSettings.gtmId !== undefined) sanitizedSettings.gtmId = validateGtmId(sanitizedSettings.gtmId);
    if (sanitizedSettings.googleSiteVerification !== undefined) {
      sanitizedSettings.googleSiteVerification = validateSiteVerification(sanitizedSettings.googleSiteVerification);
    }
    if (sanitizedSettings.organization !== undefined) {
      sanitizedSettings.organization = { ...(site.settings.organization || {}), ...validateOrganization(sanitizedSettings.organization) };
    }
    if (sanitizedSettings.cookieBannerText !== undefined) {
      sanitizedSettings.cookieBannerText = cleanPlain(sanitizedSettings.cookieBannerText, 500);
    }
    if (sanitizedSettings.maintenanceMode !== undefined) {
      sanitizedSettings.maintenanceMode = Boolean(sanitizedSettings.maintenanceMode);
    }
    for (const key of ['logoMediaId', 'faviconMediaId']) {
      if (sanitizedSettings[key] && !mongoose.isValidObjectId(sanitizedSettings[key])) {
        throw new AppError('Invalid picture', 400, 'VALIDATION_ERROR');
      }
    }
    if (Array.isArray(sanitizedSettings.thirdPartyScripts)) {
      sanitizedSettings.thirdPartyScripts = sanitizedSettings.thirdPartyScripts.slice(0, 20).map((t) => {
        if (!/^https:\/\/[A-Za-z0-9.-]+(\/[^\s"'<>]*)?$/.test(String(t?.src ?? ''))) {
          throw new AppError('Script addresses must start with https://', 400, 'VALIDATION_ERROR');
        }
        return { id: cleanPlain(t.id, 60), src: t.src, label: cleanPlain(t.label, 100), enabled: t.enabled !== false };
      });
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
