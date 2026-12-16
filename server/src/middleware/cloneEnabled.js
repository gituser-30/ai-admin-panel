import { env } from '../config/env.js';
import { AppError } from './error.js';

/** Site creation/deletion and cloning only exist while CLONE_ENABLED is true. */
export function requireCloneEnabled(_req, _res, next) {
  if (!env.CLONE_ENABLED) {
    return next(new AppError('Not found', 404, 'NOT_FOUND'));
  }
  next();
}
