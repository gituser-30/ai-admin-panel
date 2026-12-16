import { defineConfig } from 'vitest/config';

export default defineConfig({
  cacheDir: './.vitest-cache',
  test: {
    // Clone routes are tested; a local .env may switch them off.
    env: { CLONE_ENABLED: 'true', SITE_DOMAIN: '' },
    hookTimeout: 30000,
    testTimeout: 15000,
    fileParallelism: false
  }
});
