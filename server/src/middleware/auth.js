import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from './error.js';
import { getUserAuthContext } from '../config/permissions.js';

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    const token =
      req.cookies?.accessToken ||
      (authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null);

    if (!token) {
      throw new AppError('Please sign in to continue', 401, 'UNAUTHORIZED');
    }

    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    const user = await User.findById(payload.sub).select('-passwordHash');
    if (!user || !user.active) {
      throw new AppError('Your account is inactive or no longer exists', 401, 'UNAUTHORIZED');
    }

    if ((payload.tv ?? 0) !== (user.tokenVersion ?? 0)) {
      throw new AppError('Your session has expired. Please sign in again.', 401, 'UNAUTHORIZED');
    }

    req.user = user;
    req.authContext = getUserAuthContext(user);
    req.permissions = req.authContext.permissions;
    next();
  } catch (err) {
    if (err instanceof AppError) return next(err);
    return next(new AppError('Your session has expired. Please sign in again.', 401, 'UNAUTHORIZED'));
  }
}
