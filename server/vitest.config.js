import { defineConfig } from 'vitest/config';

export default defineConfig({
  cacheDir: './.vitest-cache',
  test: {
    hookTimeout: 30000,
    testTimeout: 15000,
    fileParallelism: false
  }
});
