import { Router } from 'express';
import multer from 'multer';
import crypto from 'crypto';
import path from 'path';
import sharp from 'sharp';
import { Media } from '../models/Media.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { storage } from '../services/storage/local.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'application/pdf'
]);

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/media',
  asyncHandler(async (req, res) => {
    const q = (req.query.q || '').trim();
    const filter = { siteId: req.params.id };
    if (q) {
      filter.$or = [
        { originalFilename: new RegExp(q, 'i') },
        { alt: new RegExp(q, 'i') }
      ];
    }
    const media = await Media.find(filter).sort({ createdAt: -1 }).lean();
    res.json({ media });
  })
);

router.post(
  '/sites/:id/media',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError('Please choose a file to upload', 400, 'NO_FILE');
    if (!ALLOWED_MIMES.has(req.file.mimetype)) {
      throw new AppError('Unsupported file type. Please upload an image or PDF.', 400, 'INVALID_FILE_TYPE');
    }

    const siteId = req.params.id;
    const ext = path.extname(req.file.originalname) || '.bin';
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
  asyncHandler(async (req, res) => {
    const media = await Media.findByIdAndUpdate(
      req.params.id,
      { ...(req.body.alt !== undefined ? { alt: req.body.alt } : {}) },
      { new: true }
    );
    if (!media) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');
    res.json({ media });
  })
);

router.post(
  '/media/:id/replace',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const media = await Media.findById(req.params.id);
    if (!media) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');
    if (!req.file) throw new AppError('Please choose a replacement file', 400, 'NO_FILE');

    // Overwrite the exact file path so all references keep working automatically
    await storage.saveFile(media.siteId, `assets/${media.filename}`, req.file.buffer);
    media.size = req.file.buffer.length;
    media.originalFilename = req.file.originalname;
    await media.save();

    res.json({ media });
  })
);

router.delete(
  '/media/:id',
  asyncHandler(async (req, res) => {
    await Media.findByIdAndDelete(req.params.id);
    res.json({ message: 'File deleted' });
  })
);

export default router;
