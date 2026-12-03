import { logger } from '../utils/logger.js';

export class AppError extends Error {
  constructor(message, statusCode = 400, code = 'BAD_REQUEST', details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route not found: ${req.method} ${req.originalUrl}`
    }
  });
}

export function errorHandler(err, req, res, _next) {
  const statusCode = err.statusCode || (err.name === 'CastError' ? 400 : 500);
  const code = err.code || (statusCode === 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');

  if (statusCode >= 500) {
    logger.error({ err, path: req.originalUrl, method: req.method }, 'Unhandled server error');
  }

  res.status(statusCode).json({
    error: {
      code,
      message: statusCode === 500 && process.env.NODE_ENV === 'production'
        ? 'Something went wrong. Please try again.'
        : err.message,
      ...(err.details ? { details: err.details } : {})
    }
  });
}
