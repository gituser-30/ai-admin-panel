import fs from 'fs';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'client', 'aicms-client.js');
const code = fs.readFileSync(file);
const hash = crypto.createHash('sha1').update(code).digest('hex').slice(0, 12);

export const CLIENT_JS_NAME = `aicms-client.${hash}.js`;
export const CLIENT_JS_URL = `/assets/_js/${CLIENT_JS_NAME}`;
export const clientJsBuffer = code;
