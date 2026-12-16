import http from 'http';
import mongoose from 'mongoose';
import { createApp, getAllowedOrigins } from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { getRedisClient, initRedis } from './config/redis.js';
import { logger } from './utils/logger.js';

let ioInstance = null;

export function getIO() {
  return ioInstance;
}

async function start() {
  await connectDB();
  await initRedis();

  const app = createApp();
  const server = http.createServer(app);
  // Behind a proxy: keep-alive must outlive the proxy's idle timeout.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  let cloneWorker = null;
  if (env.CLONE_ENABLED) {
    // Loaded only on demand so a server with cloning off never imports Playwright, BullMQ or Socket.io.
    const [{ CloneJob }, { Site }, worker, { Server: SocketIOServer }] = await Promise.all([
      import('./models/CloneJob.js'),
      import('./models/Site.js'),
      import('./workers/cloneWorker.js'),
      import('socket.io')
    ]);
    cloneWorker = worker;

    // Clean up any in-progress clone jobs orphaned by a previous server restart
    const staleJobs = await CloneJob.find({ status: 'running' }).select('_id siteId').lean();
    if (staleJobs.length > 0) {
      await CloneJob.updateMany(
        { _id: { $in: staleJobs.map((j) => j._id) } },
        {
          status: 'failed',
          error: 'Server restarted while cloning was in progress. Please start a new clone.',
          finishedAt: new Date(),
          progress: { step: 'Interrupted', percent: 100, message: 'Server restarted while cloning was in progress.' }
        }
      );
      await Site.updateMany({ _id: { $in: staleJobs.map((j) => j.siteId) }, status: 'cloning' }, { status: 'failed' });
      logger.warn({ count: staleJobs.length }, 'Marked orphaned running clone jobs as failed');
    }
    worker.initCloneQueue();

    ioInstance = new SocketIOServer(server, { cors: { origin: getAllowedOrigins(), credentials: true } });
    ioInstance.on('connection', (socket) => {
      socket.on('join:job', (jobId) => {
        if (jobId) socket.join(`job:${jobId}`);
      });
    });
    worker.setSocketEmitter((jobId, event, payload) => {
      if (ioInstance) ioInstance.to(`job:${jobId}`).emit(event, payload);
    });
  }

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
      if (cloneWorker) await cloneWorker.closeCloneQueue();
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
  process.on('unhandledRejection', (err) => {
    logger.error({ err }, 'Unhandled promise rejection');
  });
  process.on('uncaughtException', (err) => {
    logger.error({ err }, 'Uncaught exception');
    process.exit(1);
  });
}

start().catch((err) => {
  logger.error({ err }, 'Failed to start server');
  process.exit(1);
});
