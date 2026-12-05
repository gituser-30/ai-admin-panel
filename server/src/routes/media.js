import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import { Media } from '../models/Media.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import {
  assertDepartmentAccess,
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { storage } from '../services/storage/local.js';
import { escapeRegex } from '../utils/security.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

const MIME_TO_EXT = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
  ['image/svg+xml', '.svg'],
  ['application/pdf', '.pdf']
]);

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/media',
  requirePermission(PERMISSIONS.MEDIA_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const q = (req.query.q || '').trim();
    const filter = { siteId: req.params.id };
    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      filter.departmentId = { $in: deptScope };
    }
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [
        { originalFilename: regex },
        { alt: regex }
      ];
    }
    const media = await Media.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ media });
  })
);

router.post(
  '/sites/:id/media',
  requirePermission(PERMISSIONS.MEDIA_UPLOAD),
  requireSiteAccess('id'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError('Please choose a file to upload', 400, 'NO_FILE');
    if (!MIME_TO_EXT.has(req.file.mimetype)) {
      throw new AppError('Unsupported file type. Please upload an image or PDF.', 400, 'INVALID_FILE_TYPE');
    }

    const deptScope = getUserDepartmentScope(req.user);
    const targetDepartmentId =
      req.body.departmentId !== undefined
        ? req.body.departmentId
        : deptScope !== null
          ? req.user.primaryDepartmentId || deptScope[0] || null
          : null;
    if (deptScope !== null) {
      assertDepartmentAccess(req.user, targetDepartmentId);
    }

    const siteId = req.params.id;
    const ext = MIME_TO_EXT.get(req.file.mimetype) || path.extname(req.file.originalname) || '.bin';
    const hash = crypto.randomBytes(8).toString('hex');
    const filename = `${hash}${ext}`;
    const subpath = `assets/${filename}`;

    let buffer = req.file.buffer;
    let width = 0;
    let height = 0;

    if (req.file.mimetype.startsWith('image/') && !req.file.mimetype.includes('svg')) {
      try {
        // Strip EXIF GPS metadata automatically via sharp rotate().toBuffer()
        const img = sharp(buffer).rotate();
        const meta = await img.metadata();
        width = meta.width || 0;
        height = meta.height || 0;
        buffer = await img.toBuffer();
      } catch {
        // keep original buffer if sharp fails
      }
    }

    await storage.saveFile(siteId, subpath, buffer);
    const url = storage.getPublicUrl(siteId, subpath);

    const media = await Media.create({
      siteId,
      departmentId: targetDepartmentId || null,
      filename,
      originalFilename: req.file.originalname,
      url,
      mimeType: req.file.mimetype,
      size: buffer.length,
      width,
      height,
      alt: req.body.alt || ''
    });

    res.status(201).json({ media });
  })
);

router.patch(
  '/media/:id',
  requirePermission(PERMISSIONS.MEDIA_UPDATE),
  asyncHandler(async (req, res) => {
    const existing = await Media.findById(req.params.id).lean();
    if (!existing) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    const media = await Media.findByIdAndUpdate(
      req.params.id,
      { ...(req.body.alt !== undefined ? { alt: req.body.alt } : {}) },
      { new: true }
    );
    res.json({ media });
  })
);

router.post(
  '/media/:id/replace',
  requirePermission(PERMISSIONS.MEDIA_REPLACE),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const media = await Media.findById(req.params.id);
    if (!media) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');

    assertSiteAccess(req.user, media.siteId);
    assertDepartmentAccess(req.user, media.departmentId);

    if (!req.file) throw new AppError('Please choose a replacement file', 400, 'NO_FILE');
    if (!MIME_TO_EXT.has(req.file.mimetype)) {
      throw new AppError('Unsupported file type. Please upload an image or PDF.', 400, 'INVALID_FILE_TYPE');
    }

    // Overwrite the exact file path so all references keep working automatically
    await storage.saveFile(media.siteId, `assets/${media.filename}`, req.file.buffer);
    media.size = req.file.buffer.length;
    media.originalFilename = req.file.originalname;
    media.mimeType = req.file.mimetype;
    await media.save();

    res.json({ media });
  })
);

router.delete(
  '/media/:id',
  requirePermission(PERMISSIONS.MEDIA_DELETE),
  asyncHandler(async (req, res) => {
    const existing = await Media.findById(req.params.id).lean();
    if (!existing) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    await Media.findByIdAndDelete(req.params.id);
    res.json({ message: 'File deleted' });
  })
);

export default router;
