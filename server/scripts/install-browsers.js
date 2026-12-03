import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const browsersDir = path.join(rootDir, '.playwright-browsers');
const tmpDir = path.join(rootDir, '.tmp');

fs.mkdirSync(browsersDir, { recursive: true });
fs.mkdirSync(tmpDir, { recursive: true });

execSync('npx playwright install chromium', {
  cwd: path.resolve(__dirname, '..'),
  stdio: 'inherit',
  env: {
    ...process.env,
    PLAYWRIGHT_BROWSERS_PATH: browsersDir,
    TEMP: tmpDir,
    TMP: tmpDir
  }
});
