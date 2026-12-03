import crypto from 'crypto';

const responseCache = new Map();

export class LLMProvider {
  hashInput(input) {
    return crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
  }

  getCached(key) {
    return responseCache.get(key);
  }

  setCached(key, value) {
    if (responseCache.size > 500) {
      const firstKey = responseCache.keys().next().value;
      responseCache.delete(firstKey);
    }
    responseCache.set(key, value);
  }

  async json({ system, user, schema, images = [], cacheKey = null }) {
    throw new Error('Not implemented');
  }

  async text({ system, user }) {
    throw new Error('Not implemented');
  }
}
