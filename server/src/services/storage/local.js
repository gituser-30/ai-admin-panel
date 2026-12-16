import fs from 'fs/promises';
import path from 'path';
import { StorageProvider } from './StorageProvider.js';
import { getStorageRoot, isInside } from '../images/paths.js';
import { writeFileAtomic } from '../images/fsutil.js';

export class LocalStorageProvider extends StorageProvider {
  getSiteDir(siteId) {
    return path.join(getStorageRoot(), 'sites', String(siteId));
  }

  resolvePath(siteId, subpath) {
    const clean = String(subpath).replace(/^\/+/, '');
    const siteDir = path.resolve(this.getSiteDir(siteId));
    const full = path.resolve(siteDir, clean);
    // separator-aware: "<siteDir>x" must not count as inside "<siteDir>"
    if (!isInside(siteDir, full)) {
      throw new Error('Invalid storage path');
    }
    return full;
  }

  async saveFile(siteId, subpath, buffer) {
    const fullPath = this.resolvePath(siteId, subpath);
    await writeFileAtomic(fullPath, buffer);
    return fullPath;
  }

  async readFile(siteId, subpath) {
    const fullPath = this.resolvePath(siteId, subpath);
    return fs.readFile(fullPath);
  }

  async deleteFile(siteId, subpath) {
    const fullPath = this.resolvePath(siteId, subpath);
    await fs.rm(fullPath, { force: true });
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
