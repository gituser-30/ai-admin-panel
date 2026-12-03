import { AppError } from './error.js';

export function validate(schemas = {}) {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) {
          throw new AppError('Invalid URL parameters', 400, 'VALIDATION_ERROR', parsed.error.flatten().fieldErrors);
        }
        req.params = parsed.data;
      }
      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) {
          throw new AppError('Invalid query parameters', 400, 'VALIDATION_ERROR', parsed.error.flatten().fieldErrors);
        }
        req.query = parsed.data;
      }
      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError('Please check the entered fields', 400, 'VALIDATION_ERROR', parsed.error.flatten().fieldErrors);
        }
        req.body = parsed.data;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
