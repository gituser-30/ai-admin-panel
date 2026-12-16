import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import mongoose from 'mongoose';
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
import { logger } from '../utils/logger.js';
import { Block } from '../models/Block.js';
import { detectFileType, svgProblem } from '../services/images/detect.js';
import { ensureVariants, removeVariants, MAX_INPUT_PIXELS } from '../services/images/variants.js';

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_ALT_LENGTH = 300;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 }
});

// Run multer, turning its errors into friendly 4xx answers instead of a 500.
const uploadSingle = (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError('This file is too big. The limit is 15 MB. Please shrink it and try again.', 413, 'FILE_TOO_LARGE'));
      }
      return next(new AppError('The upload could not be read. Please choose one file and try again.', 400, 'UPLOAD_FAILED'));
    }
    return next(err);
  });
};

function parseAlt(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new AppError('The description must be text', 400, 'INVALID_ALT');
  const alt = value.trim();
  if (alt.length > MAX_ALT_LENGTH) {
    throw new AppError(`The description is too long (maximum ${MAX_ALT_LENGTH} characters)`, 400, 'INVALID_ALT');
  }
  return alt;
}

function assertObjectId(value, label) {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value) || !/^[a-f0-9]{24}$/i.test(value)) {
    throw new AppError(`Invalid ${label}`, 400, 'INVALID_ID');
  }
}

/** Detect the real type of an uploaded buffer and prepare it for storage. */
async function inspectUpload(buffer) {
  const type = await detectFileType(buffer);
  if (!type) {
    throw new AppError('Unsupported or damaged file. Please upload a JPG, PNG, WebP, GIF, SVG or PDF.', 400, 'INVALID_FILE_TYPE');
  }
  if (type.kind === 'svg') {
    const problem = svgProblem(buffer);
    if (problem) {
      throw new AppError(
        `This SVG contains ${problem}, which is not allowed. Please export a plain SVG without scripts or external links.`,
        400,
        'UNSAFE_SVG'
      );
    }
    return { type, buffer, width: 0, height: 0 };
  }
  if (type.kind === 'pdf' || type.kind === 'gif') {
    // gifs may be animated: store exactly as uploaded
    return { type, buffer, width: type.width || 0, height: type.height || 0 };
  }
  let out;
  try {
    // rotate() applies EXIF orientation; re-encoding drops EXIF (incl. GPS) metadata
    out = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).rotate().toBuffer();
  } catch {
    // never store a file we could not decode and re-encode ourselves
    throw new AppError('This picture is damaged or unsupported. Please export it again and retry.', 400, 'INVALID_FILE_TYPE');
  }
  return { type, buffer: out, width: type.width, height: type.height };
}

async function refreshVariants(siteId, url) {
  try {
    await ensureVariants(String(siteId), url);
  } catch (err) {
    logger.warn({ err: err.message, url }, 'Could not build image variants');
  }
}

const sameExt = (a, b) => {
  const n = (e) => (e === '.jpeg' ? '.jpg' : e.toLowerCase());
  return n(a) === n(b);
};

const router = Router();
router.use(authenticate);

router.param('id', (req, res, next, id) => {
  try {
    assertObjectId(id, 'id');
    next();
  } catch (err) {
    next(err);
  }
});

router.get(
  '/sites/:id/media',
  requirePermission(PERMISSIONS.MEDIA_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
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
  uploadSingle,
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError('Please choose a file to upload', 400, 'NO_FILE');
    const alt = parseAlt(req.body.alt);

    let requestedDept = req.body.departmentId;
    if (requestedDept === '' || requestedDept === 'null') requestedDept = null;
    if (requestedDept !== undefined && requestedDept !== null) assertObjectId(requestedDept, 'department id');

    const deptScope = getUserDepartmentScope(req.user);
    const targetDepartmentId =
      requestedDept !== undefined
        ? requestedDept
        : deptScope !== null
          ? req.user.primaryDepartmentId || deptScope[0] || null
          : null;
    if (deptScope !== null) {
      assertDepartmentAccess(req.user, targetDepartmentId);
    }

    const { type, buffer, width, height } = await inspectUpload(req.file.buffer);

    const siteId = req.params.id;
    const filename = `${crypto.randomBytes(8).toString('hex')}${type.ext}`;
    const subpath = `assets/${filename}`;

    await storage.saveFile(siteId, subpath, buffer);
    const url = storage.getPublicUrl(siteId, subpath);
    await refreshVariants(siteId, url);

    const media = await Media.create({
      siteId,
      departmentId: targetDepartmentId || null,
      filename,
      originalFilename: String(req.file.originalname || '').slice(0, 255),
      url,
      mimeType: type.mime,
      size: buffer.length,
      width,
      height,
      alt: alt || ''
    });

    res.status(201).json({ media });
  })
);

router.patch(
  '/media/:id',
  requirePermission(PERMISSIONS.MEDIA_UPDATE),
  asyncHandler(async (req, res) => {
    const alt = parseAlt(req.body?.alt);
    const existing = await Media.findById(req.params.id).lean();
    if (!existing) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    const media = await Media.findByIdAndUpdate(
      req.params.id,
      { ...(alt !== undefined ? { alt } : {}) },
      { new: true }
    );
    res.json({ media });
  })
);

router.post(
  '/media/:id/replace',
  requirePermission(PERMISSIONS.MEDIA_REPLACE),
  uploadSingle,
  asyncHandler(async (req, res) => {
    const media = await Media.findById(req.params.id);
    if (!media) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');

    assertSiteAccess(req.user, media.siteId);
    assertDepartmentAccess(req.user, media.departmentId);

    if (!req.file) throw new AppError('Please choose a replacement file', 400, 'NO_FILE');

    const { type, buffer, width, height } = await inspectUpload(req.file.buffer);
    const currentExt = path.extname(media.filename);
    if (!sameExt(currentExt, type.ext)) {
      throw new AppError(
        `The replacement must be the same kind of file (${currentExt.replace('.', '').toUpperCase()}), but you chose a ${type.ext.replace('.', '').toUpperCase()}. Upload it as a new file instead.`,
        400,
        'REPLACE_TYPE_MISMATCH'
      );
    }

    // Overwrite the exact file path so all references keep working automatically
    await storage.saveFile(media.siteId, `assets/${media.filename}`, buffer);
    await refreshVariants(media.siteId, media.url);
    media.size = buffer.length;
    media.width = width;
    media.height = height;
    media.originalFilename = String(req.file.originalname || '').slice(0, 255);
    media.mimeType = type.mime;
    await media.save();

    res.json({ media });
  })
);

/** True when a block's stored content mentions this file. Scans the site's blocks one by one. */
async function usedByBlock(siteId, filename) {
  const cursor = Block.find({ siteId }).lean().cursor();
  for await (const block of cursor) {
    if (JSON.stringify(block).includes(filename)) return true;
  }
  return false;
}

router.delete(
  '/media/:id',
  requirePermission(PERMISSIONS.MEDIA_DELETE),
  asyncHandler(async (req, res) => {
    const existing = await Media.findById(req.params.id).lean();
    if (!existing) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    await Media.findByIdAndDelete(req.params.id);

    let kept = null;
    const other = await Media.exists({
      _id: { $ne: existing._id },
      siteId: existing.siteId,
      $or: [{ filename: existing.filename }, { url: existing.url }]
    });
    if (other) kept = 'another library entry uses it';
    else if (await usedByBlock(existing.siteId, existing.filename)) kept = 'a page still uses it';

    if (!kept) {
      try {
        await removeVariants(String(existing.siteId), existing.url);
        await storage.deleteFile(existing.siteId, `assets/${existing.filename}`);
      } catch (err) {
        logger.warn({ err: err.message }, 'Could not remove media files');
      }
    }

    res.json({
      message: kept ? `File removed from the library. The file itself was kept because ${kept}.` : 'File deleted',
      fileKept: Boolean(kept)
    });
  })
);

export default router;
