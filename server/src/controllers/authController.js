import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../middleware/error.js';
import { logAudit } from '../utils/audit.js';
import { getUserAuthContext } from '../config/permissions.js';

function formatAuthUser(user, { includeFullDoc = false } = {}) {
  const authContext = getUserAuthContext(user);
  const base = includeFullDoc
    ? (() => {
        const obj = typeof user.toObject === 'function' ? user.toObject() : { ...user };
        delete obj.passwordHash;
        delete obj.resetTokenHash;
        return obj;
      })()
    : {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        siteIds: user.siteIds
      };

  return {
    ...base,
    departmentIds: user.departmentIds || [],
    primaryDepartmentId: user.primaryDepartmentId || null,
    permissionOverrides: authContext.permissionOverrides,
    permissions: authContext.permissions,
    roleScope: authContext.scope,
    isLegacyRole: authContext.isLegacyRole
  };
}

function signAccessToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role },
    env.JWT_SECRET,
    { expiresIn: '2h' }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), type: 'refresh' },
    env.JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
}

function getCookieOptions(maxAge) {
  const secure =
    env.COOKIE_SECURE === 'true'
      ? true
      : env.COOKIE_SECURE === 'false'
        ? false
        : env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    ...(maxAge !== undefined ? { maxAge } : {})
  };
}

function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie('accessToken', accessToken, getCookieOptions(2 * 60 * 60 * 1000));
  res.cookie('refreshToken', refreshToken, getCookieOptions(7 * 24 * 60 * 60 * 1000));
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase().trim() });

  if (!user || !user.active) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (user.lockUntil && user.lockUntil > new Date()) {
    throw new AppError('Account temporarily locked due to too many failed attempts. Try again later.', 429, 'ACCOUNT_LOCKED');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    user.failedLoginAttempts += 1;
    if (user.failedLoginAttempts >= 5) {
      user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
    }
    await user.save();
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  setAuthCookies(res, accessToken, refreshToken);

  await logAudit({ userId: user._id, action: 'auth.login', ip: req.ip });

  res.json({
    user: formatAuthUser(user),
    accessToken
  });
}

export async function refresh(req, res) {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  if (!token) {
    throw new AppError('Refresh token missing', 401, 'UNAUTHORIZED');
  }
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_REFRESH_SECRET);
  } catch {
    throw new AppError('Session expired. Please sign in again.', 401, 'UNAUTHORIZED');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.active) {
    throw new AppError('Account inactive', 401, 'UNAUTHORIZED');
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  setAuthCookies(res, accessToken, refreshToken);

  res.json({ accessToken });
}

export async function logout(_req, res) {
  const opts = getCookieOptions();
  res.clearCookie('accessToken', opts);
  res.clearCookie('refreshToken', opts);
  res.json({ message: 'Signed out' });
}

export async function me(req, res) {
  res.json({ user: formatAuthUser(req.user, { includeFullDoc: true }) });
}

export async function forgotPassword(req, res) {
  const { email } = req.body;
  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (user) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    user.resetTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.resetTokenExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();
    // In production, send email via SMTP if configured
  }
  res.json({ message: 'If that email is registered, a password reset link has been sent.' });
}

export async function resetPassword(req, res) {
  const { token, password } = req.body;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const user = await User.findOne({
    resetTokenHash: tokenHash,
    resetTokenExpiresAt: { $gt: new Date() }
  });
  if (!user) {
    throw new AppError('Reset link is invalid or has expired', 400, 'INVALID_RESET_TOKEN');
  }

  user.passwordHash = await bcrypt.hash(password, 12);
  user.resetTokenHash = null;
  user.resetTokenExpiresAt = null;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  res.json({ message: 'Password updated. You can now sign in.' });
}
