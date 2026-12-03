import fs from 'fs/promises';
import path from 'path';
import { STORAGE_ROOT } from '../../config/env.js';
import { StorageProvider } from './StorageProvider.js';

export class LocalStorageProvider extends StorageProvider {
  getSiteDir(siteId) {
    return path.join(STORAGE_ROOT, 'sites', String(siteId));
  }

  resolvePath(siteId, subpath) {
    const clean = subpath.replace(/^\/+/, '');
    const siteDir = this.getSiteDir(siteId);
    const full = path.resolve(siteDir, clean);
    if (!full.startsWith(siteDir)) {
      throw new Error('Invalid storage path');
    }
    return full;
  }

  async saveFile(siteId, subpath, buffer) {
    const fullPath = this.resolvePath(siteId, subpath);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    return fullPath;
  }

  async readFile(siteId, subpath) {
    const fullPath = this.resolvePath(siteId, subpath);
    return fs.readFile(fullPath);
  }

  async exists(siteId, subpath) {
    try {
      const fullPath = this.resolvePath(siteId, subpath);
      await fs.access(fullPath);
      return true;
    } catch {
      return false;
    }
  }

  getPublicUrl(siteId, subpath) {
    const clean = subpath.replace(/^\/+/, '').replace(/\\/g, '/');
    return `/assets/${siteId}/${clean}`;
  }
}

export const storage = new LocalStorageProvider();
