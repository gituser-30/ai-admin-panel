import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

export async function connectDB() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGO_URI);
  logger.info({ uri: env.MONGO_URI.replace(/\/\/.*@/, '//***@') }, 'Connected to MongoDB');
}
