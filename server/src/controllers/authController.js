import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../middleware/error.js';
import { logAudit } from '../utils/audit.js';
import { getUserAuthContext } from '../config/permissions.js';
import { sendMail } from '../services/security/mailer.js';

function formatAuthUser(user, { includeFullDoc = false } = {}) {
  const authContext = getUserAuthContext(user);
  const base = includeFullDoc
    ? (() => {
        const obj = typeof user.toObject === 'function' ? user.toObject() : { ...user };
        delete obj.passwordHash;
        delete obj.resetTokenHash;
        delete obj.resetTokenExpiresAt;
        delete obj.lockUntil;
        delete obj.tokenVersion;
        delete obj.failedLoginAttempts;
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

const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60 * 1000;
const RESET_TOKEN_MS = 30 * 60 * 1000;
// Valid bcrypt hash of a random string: unknown accounts cost the same time as real ones
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

function signAccessToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, tv: user.tokenVersion ?? 0 },
    env.JWT_SECRET,
    { expiresIn: '2h', algorithm: 'HS256' }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), type: 'refresh', tv: user.tokenVersion ?? 0 },
    env.JWT_REFRESH_SECRET,
    { expiresIn: '7d', algorithm: 'HS256' }
  );
}

function getCookieOptions(maxAge, path = '/') {
  const secure =
    env.COOKIE_SECURE === 'true'
      ? true
      : env.COOKIE_SECURE === 'false'
        ? false
        : env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path,
    ...(maxAge !== undefined ? { maxAge } : {})
  };
}

// The refresh token is only ever needed by /api/auth, so it is not sent anywhere else
const REFRESH_PATH = '/api/auth';

function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie('accessToken', accessToken, getCookieOptions(2 * 60 * 60 * 1000));
  res.cookie('refreshToken', refreshToken, getCookieOptions(7 * 24 * 60 * 60 * 1000, REFRESH_PATH));
}

function clearAuthCookies(res) {
  res.clearCookie('accessToken', getCookieOptions());
  res.clearCookie('refreshToken', getCookieOptions(undefined, REFRESH_PATH));
  res.clearCookie('refreshToken', getCookieOptions()); // older sessions used path "/"
}

export async function revokeSessions(userId) {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
}

const LOGIN_FAILED = () =>
  new AppError('Invalid email or password, or the account is temporarily locked.', 401, 'INVALID_CREDENTIALS');

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase().trim() });
  const now = new Date();

  if (!user || !user.active || (user.lockUntil && user.lockUntil > now)) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw LOGIN_FAILED();
  }

  // Reserve an attempt atomically before checking the password, so parallel guesses
  // cannot all slip under the limit.
  if (user.lockUntil) {
    await User.updateOne({ _id: user._id, lockUntil: { $lte: now } }, { $set: { failedLoginAttempts: 0, lockUntil: null } });
  }
  const reserved = await User.findOneAndUpdate(
    { _id: user._id },
    { $inc: { failedLoginAttempts: 1 } },
    { new: true }
  );
  if (!reserved) throw LOGIN_FAILED(); // account removed while signing in
  if (reserved.failedLoginAttempts > MAX_FAILED_LOGINS) {
    await User.updateOne({ _id: user._id, lockUntil: null }, { $set: { lockUntil: new Date(Date.now() + LOCK_MS) } });
    await bcrypt.compare(password, DUMMY_HASH);
    throw LOGIN_FAILED();
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    if (reserved.failedLoginAttempts >= MAX_FAILED_LOGINS) {
      await User.updateOne({ _id: user._id }, { $set: { lockUntil: new Date(Date.now() + LOCK_MS) } });
    }
    await logAudit({ userId: user._id, action: 'auth.login_failed', ip: req.ip });
    throw LOGIN_FAILED();
  }

  const fresh = await User.findOneAndUpdate(
    { _id: user._id },
    { $set: { failedLoginAttempts: 0, lockUntil: null } },
    { new: true }
  );

  if (!fresh) throw LOGIN_FAILED();
  const accessToken = signAccessToken(fresh);
  const refreshToken = signRefreshToken(fresh);
  setAuthCookies(res, accessToken, refreshToken);

  await logAudit({ userId: user._id, action: 'auth.login', ip: req.ip });

  res.json({
    user: formatAuthUser(fresh),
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
    payload = jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw new AppError('Session expired. Please sign in again.', 401, 'UNAUTHORIZED');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.active || payload.type !== 'refresh' || (payload.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    throw new AppError('Session expired. Please sign in again.', 401, 'UNAUTHORIZED');
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  setAuthCookies(res, accessToken, refreshToken);

  res.json({ accessToken });
}

export async function logout(req, res) {
  // Signing out revokes every refresh and access token of this account
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  if (token) {
    try {
      const payload = jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] });
      await User.updateOne({ _id: payload.sub, tokenVersion: payload.tv ?? 0 }, { $inc: { tokenVersion: 1 } });
    } catch {
      /* invalid or expired token: nothing to revoke */
    }
  }
  clearAuthCookies(res);
  res.json({ message: 'Signed out' });
}

export async function me(req, res) {
  res.json({ user: formatAuthUser(req.user, { includeFullDoc: true }) });
}

export async function changePassword(req, res) {
  const { currentPassword, password } = req.body;
  const user = await User.findById(req.user._id);
  const ok = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!ok) throw new AppError('Your current password is not correct', 400, 'INVALID_PASSWORD');

  user.passwordHash = await bcrypt.hash(password, 12);
  user.mustChangePassword = false;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  setAuthCookies(res, signAccessToken(user), signRefreshToken(user));
  await logAudit({ userId: user._id, action: 'auth.password_change', ip: req.ip });
  res.json({ message: 'Password updated' });
}

const FORGOT_MESSAGE = 'If that email is registered, a password reset link has been sent.';

export async function forgotPassword(req, res) {
  const { email } = req.body;
  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (user && user.active) {
    const rawToken = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    user.resetTokenExpiresAt = new Date(Date.now() + RESET_TOKEN_MS);
    await user.save();
    const link = `${env.ADMIN_BASE_URL.replace(/\/+$/, '')}/reset-password?token=${rawToken}`;
    // Not awaited: the answer must not reveal whether an account exists (by content or by timing)
    sendMail({
      to: user.email,
      subject: 'Reset your password',
      text: `Open this link to choose a new password. It works once and expires in 30 minutes.\n\n${link}\n\nIf you did not ask for this, ignore this email.`
    });
    await logAudit({ userId: user._id, action: 'auth.password_reset_requested', ip: req.ip });
  } else {
    await bcrypt.compare('x', DUMMY_HASH);
  }
  res.json({ message: FORGOT_MESSAGE });
}

export async function resetPassword(req, res) {
  const { token, password } = req.body;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const passwordHash = await bcrypt.hash(password, 12);
  // One atomic step: only one request can ever consume a token
  const user = await User.findOneAndUpdate(
    { resetTokenHash: tokenHash, resetTokenExpiresAt: { $gt: new Date() }, active: true },
    {
      $set: {
        passwordHash,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        failedLoginAttempts: 0,
        lockUntil: null,
        mustChangePassword: false
      },
      $inc: { tokenVersion: 1 }
    },
    { new: true }
  );
  if (!user) {
    throw new AppError('Reset link is invalid or has expired', 400, 'INVALID_RESET_TOKEN');
  }
  await logAudit({ userId: user._id, action: 'auth.password_reset', ip: req.ip });
  res.json({ message: 'Password updated. You can now sign in.' });
}
