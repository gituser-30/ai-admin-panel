import { Queue, Worker } from 'bullmq';
import { getRedisClient, isRedisAvailable } from '../config/redis.js';
import { runClonePipeline } from '../services/clone/pipeline.js';
import { logger } from '../utils/logger.js';

let bullQueue = null;
let bullWorker = null;
let ioEmitter = () => {};

export function setSocketEmitter(fn) {
  ioEmitter = fn;
}

export function initCloneQueue() {
  if (isRedisAvailable() && getRedisClient()) {
    const connection = getRedisClient();
    bullQueue = new Queue('clone-jobs', { connection });
    bullWorker = new Worker(
      'clone-jobs',
      async (job) => {
        await runClonePipeline(job.data.jobId, ioEmitter);
      },
      { connection, concurrency: 2 }
    );
    bullWorker.on('failed', (job, err) => {
      logger.error({ jobId: job?.data?.jobId, err: err.message }, 'BullMQ clone worker failed');
    });
    logger.info('Clone queue initialized with BullMQ + Redis');
  } else {
    logger.info('Clone queue using in-process runner');
  }
}

export async function enqueueCloneJob(jobId) {
  if (bullQueue) {
    await bullQueue.add('clone', { jobId: String(jobId) });
    return;
  }

  // In-process async execution fallback
  setImmediate(() => {
    runClonePipeline(jobId, ioEmitter).catch((err) => {
      logger.error({ jobId, err: err.message }, 'In-process clone job failed');
    });
  });
}

export async function closeCloneQueue() {
  if (bullWorker) {
    await bullWorker.close();
    bullWorker = null;
  }
  if (bullQueue) {
    await bullQueue.close();
    bullQueue = null;
  }
}
