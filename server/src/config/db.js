import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export async function connectDB(retries = 3) {
  mongoose.set('strictQuery', true);
  let lastError = null;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await mongoose.connect(env.MONGO_URI, {
        retryWrites: true,
        serverSelectionTimeoutMS: 20000,
        socketTimeoutMS: 60000,
        maxPoolSize: 10,
        family: 4
      });
      logger.info({ uri: env.MONGO_URI.replace(/\/\/.*@/, '//***@') }, 'Connected to MongoDB');
      return;
    } catch (err) {
      lastError = err;
      logger.warn({ attempt, retries, err: err.message }, 'MongoDB connection attempt failed, retrying...');
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }
  throw lastError;
}
