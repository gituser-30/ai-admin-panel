import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

let redisClient = null;
let redisAvailable = false;

export async function initRedis() {
  if (!env.REDIS_URL) {
    logger.info('REDIS_URL not set; using in-process queue fallback');
    return null;
  }

  try {
    const client = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      connectTimeout: 2000,
      lazyConnect: true,
      retryStrategy: () => null
    });

    await client.connect();
    await client.ping();
    redisClient = client;
    redisAvailable = true;
    logger.info('Connected to Redis');
    return redisClient;
  } catch (err) {
    logger.warn({ err: err.message }, 'Redis unavailable; using in-process queue fallback');
    redisAvailable = false;
    return null;
  }
}

export function getRedisClient() {
  return redisClient;
}

export function isRedisAvailable() {
  return redisAvailable;
}
