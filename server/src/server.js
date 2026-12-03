import http from 'http';
import mongoose from 'mongoose';
import { Server as SocketIOServer } from 'socket.io';
import { createApp, getAllowedOrigins } from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { getRedisClient, initRedis } from './config/redis.js';
import { closeCloneQueue, initCloneQueue, setSocketEmitter } from './workers/cloneWorker.js';
import { logger } from './utils/logger.js';

let ioInstance = null;

export function getIO() {
  return ioInstance;
}

async function start() {
  await connectDB();
  await initRedis();
  initCloneQueue();

  const app = createApp();
  const server = http.createServer(app);

  ioInstance = new SocketIOServer(server, {
    cors: {
      origin: getAllowedOrigins(),
      credentials: true
    }
  });

  ioInstance.on('connection', (socket) => {
    socket.on('join:job', (jobId) => {
      if (jobId) socket.join(`job:${jobId}`);
    });
  });

  setSocketEmitter((jobId, event, payload) => {
    if (ioInstance) {
      ioInstance.to(`job:${jobId}`).emit(event, payload);
    }
  });

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'AI Website Cloner + CMS server listening');
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Received shutdown signal, closing server gracefully');

    const forceTimer = setTimeout(() => {
      logger.error('Forced exit after shutdown timeout');
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    try {
      if (ioInstance) {
        ioInstance.close();
      }
      await new Promise((resolve) => server.close(resolve));
      await closeCloneQueue();
      const redis = getRedisClient();
      if (redis) {
        await redis.quit().catch(() => {});
      }
      await mongoose.connection.close();
      logger.info('Graceful shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
