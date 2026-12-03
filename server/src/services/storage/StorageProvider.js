export class StorageProvider {
  async saveFile(_siteId, _subpath, _buffer) {
    throw new Error('Not implemented');
  }
  async readFile(_siteId, _subpath) {
    throw new Error('Not implemented');
  }
  async exists(_siteId, _subpath) {
    throw new Error('Not implemented');
  }
  getPublicUrl(_siteId, _subpath) {
    throw new Error('Not implemented');
  }
}
