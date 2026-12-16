import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

/** Write a file atomically: temp file in the same directory, then rename over the target. */
export async function writeFileAtomic(fullPath, data) {
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  const tmp = `${fullPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, fullPath);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}
