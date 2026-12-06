import crypto from 'crypto';
import { Site } from '../models/Site.js';
import { CloneJob } from '../models/CloneJob.js';
import { AppError } from '../middleware/error.js';
import { assertSiteAccess } from '../middleware/permissions.js';
import { assertSafeUrl } from '../services/security/ssrfGuard.js';
import { enqueueCloneJob } from '../workers/cloneWorker.js';
import { logAudit } from '../utils/audit.js';

export async function startClone(req, res) {
  const { url, siteName, options = {}, consent } = req.body;
  if (!consent) {
    throw new AppError('Please confirm that you own this website or have permission to clone it.', 400, 'CONSENT_REQUIRED');
  }

  const parsed = await assertSafeUrl(url, {
    allowLocalhostInTest: process.env.NODE_ENV !== 'production' && (url.includes('127.0.0.1') || url.includes('localhost'))
  });

  const baseDomain = parsed.hostname.toLowerCase();
  const existingCount = await Site.countDocuments({ domain: new RegExp(`^${baseDomain.replace(/\./g, '\\.')}`) });
  const domain = existingCount > 0 ? `${baseDomain}-${existingCount + 1}` : baseDomain;

  const site = await Site.create({
    name: siteName || parsed.hostname,
    sourceUrl: parsed.toString(),
    domain,
    status: 'cloning',
    ownerId: req.user._id,
    consentConfirmedAt: new Date(),
    previewToken: crypto.randomBytes(16).toString('hex')
  });

  if (req.user.role !== 'superadmin') {
    req.user.siteIds.push(site._id);
    await req.user.save();
  }

  const job = await CloneJob.create({
    siteId: site._id,
    sourceUrl: parsed.toString(),
    options: {
      maxPages: options.maxPages ?? 50,
      depth: options.depth ?? 4,
      includeSubdomains: options.includeSubdomains ?? false,
      respectRobots: options.respectRobots ?? true
    },
    status: 'queued'
  });

  await enqueueCloneJob(job._id);

  await logAudit({
    userId: req.user._id,
    siteId: site._id,
    action: 'clone.start',
    entityType: 'clone-job',
    entityId: job._id,
    details: { url: parsed.toString() },
    ip: req.ip
  });

  res.status(202).json({ jobId: job._id, siteId: site._id, domain: site.domain });
}

export async function getCloneJob(req, res) {
  const job = await CloneJob.findById(req.params.jobId).lean();
  if (!job) {
    throw new AppError('Clone job not found', 404, 'JOB_NOT_FOUND');
  }
  assertSiteAccess(req.user, job.siteId);
  res.json({ job });
}

export async function getCloneReport(req, res) {
  const job = await CloneJob.findById(req.params.jobId)
    .select('siteId status stats diffReport averageSimilarity startedAt finishedAt')
    .lean();
  if (!job) {
    throw new AppError('Clone job not found', 404, 'JOB_NOT_FOUND');
  }
  assertSiteAccess(req.user, job.siteId);
  res.json({ report: job });
}

export async function cancelCloneJob(req, res) {
  const existing = await CloneJob.findById(req.params.jobId).lean();
  if (!existing) {
    throw new AppError('Clone job not found', 404, 'JOB_NOT_FOUND');
  }
  assertSiteAccess(req.user, existing.siteId);

  const job = await CloneJob.findByIdAndUpdate(
    req.params.jobId,
    { status: 'cancelled', finishedAt: new Date() },
    { new: true }
  );
  res.json({ job });
}

export async function resyncSite(req, res) {
  const site = await Site.findById(req.params.siteId);
  if (!site || !site.sourceUrl) {
    throw new AppError('Website or original URL not found', 404, 'SITE_NOT_FOUND');
  }
  const job = await CloneJob.create({
    siteId: site._id,
    sourceUrl: site.sourceUrl,
    status: 'queued'
  });
  await enqueueCloneJob(job._id);
  res.status(202).json({ jobId: job._id, message: 'Re-sync started' });
}

export async function syncRemainingPages(req, res) {
  const site = await Site.findById(req.params.siteId);
  if (!site || !site.sourceUrl) {
    throw new AppError('Website or original URL not found', 404, 'SITE_NOT_FOUND');
  }

  const { maxPages = 300, depth = 6, targetUrls = [] } = req.body || {};

  const job = await CloneJob.create({
    siteId: site._id,
    sourceUrl: site.sourceUrl,
    options: {
      maxPages: Number(maxPages) || 300,
      depth: Number(depth) || 6,
      includeSubdomains: false,
      respectRobots: true,
      mode: 'incremental',
      targetUrls: Array.isArray(targetUrls) ? targetUrls.filter(Boolean) : []
    },
    status: 'queued'
  });

  await enqueueCloneJob(job._id);

  await logAudit({
    userId: req.user._id,
    siteId: site._id,
    action: 'clone.sync-remaining',
    entityType: 'clone-job',
    entityId: job._id,
    details: { maxPages, targetUrlsCount: targetUrls.length },
    ip: req.ip
  });

  res.status(202).json({ jobId: job._id, message: 'Syncing remaining pages into your website' });
}
