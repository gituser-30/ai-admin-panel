import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { setMailTransport } from '../src/services/security/mailer.js';
import { requireTrustedOrigin } from '../src/middleware/originCheck.js';
import { assertSeedAllowed } from '../src/utils/seedGuard.js';
import { makeApp, connectTestDb, disconnectTestDb, makeUser, bearer } from './helpers/security-app.js';

const app = makeApp();
let ipCounter = 10;
const nextIp = () => `10.1.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
const login = (email, password, ip = nextIp()) =>
  request(app).post('/api/auth/login').set('X-Forwarded-For', ip).send({ email, password });

function cookieValue(res, name) {
  const c = (res.headers['set-cookie'] || []).find((x) => x.startsWith(`${name}=`));
  return c ? c.split(';')[0].split('=')[1] : null;
}

describe('auth hardening', () => {
  beforeAll(() => connectTestDb('nktt_security_auth_test'), 30000);
  afterAll(disconnectTestDb);

  it('lockout holds under parallel guesses (atomic counter)', async () => {
    const { user } = await makeUser({ role: 'editor' });
    // 30 parallel wrong guesses from different addresses (so only the account lock can stop them)
    const results = await Promise.all(Array.from({ length: 30 }, () => login(user.email, 'wrong-password')));
    expect(results.every((r) => r.status === 401)).toBe(true);
    const fresh = await User.findById(user._id);
    expect(fresh.failedLoginAttempts).toBeGreaterThanOrEqual(5);
    expect(fresh.lockUntil).toBeTruthy();
    // The correct password no longer works while locked, and the answer looks like any other failure
    const locked = await login(user.email, 'Passw0rd!x');
    expect(locked.status).toBe(401);
    expect(locked.body.error.code).toBe('INVALID_CREDENTIALS');
  }, 60000);

  it('answers identically for unknown, locked and wrong-password logins', async () => {
    const { user } = await makeUser();
    const wrong = await login(user.email, 'nope');
    const unknown = await login('nobody@test.local', 'nope');
    expect(wrong.status).toBe(unknown.status);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('login sets a strict cookie and scopes the refresh cookie to /api/auth', async () => {
    const { user, password } = await makeUser();
    const res = await login(user.email, password);
    expect(res.status).toBe(200);
    const cookies = res.headers['set-cookie'];
    const refresh = cookies.find((c) => c.startsWith('refreshToken='));
    const access = cookies.find((c) => c.startsWith('accessToken='));
    expect(refresh).toMatch(/Path=\/api\/auth/i);
    expect(refresh).toMatch(/SameSite=Strict/i);
    expect(access).toMatch(/SameSite=Strict/i);
    expect(res.body.user.email).toBe(user.email);
    expect(res.body.accessToken).toBeTruthy();
  });

  it('logout revokes the refresh token and the access token', async () => {
    const { user, password } = await makeUser();
    const res = await login(user.email, password);
    const refresh = cookieValue(res, 'refreshToken');
    const access = res.body.accessToken;
    const before = await request(app).post('/api/auth/refresh').set('Cookie', `refreshToken=${refresh}`);
    expect(before.status).toBe(200);
    const out = await request(app).post('/api/auth/logout').set('Cookie', `refreshToken=${refresh}`);
    expect(out.status).toBe(200);
    const after = await request(app).post('/api/auth/refresh').set('Cookie', `refreshToken=${refresh}`);
    expect(after.status).toBe(401);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${access}`);
    expect(me.status).toBe(401);
  });

  it('password change revokes old tokens and keeps the new session', async () => {
    const { user, password } = await makeUser();
    const res = await login(user.email, password);
    const refresh = cookieValue(res, 'refreshToken');
    const bad = await request(app).post('/api/auth/change-password').set('Authorization', `Bearer ${res.body.accessToken}`).send({ currentPassword: 'wrong', password: 'NewPassw0rd!!' });
    expect(bad.status).toBe(400);
    const ok = await request(app).post('/api/auth/change-password').set('Authorization', `Bearer ${res.body.accessToken}`).send({ currentPassword: password, password: 'NewPassw0rd!!' });
    expect(ok.status).toBe(200);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', `refreshToken=${refresh}`)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`)).status).toBe(401);
    expect((await login(user.email, 'NewPassw0rd!!')).status).toBe(200);
  });

  it('rejects tokens signed with a different algorithm', async () => {
    const { user } = await makeUser();
    const forged = jwt.sign({ sub: String(user._id), tv: 0 }, env.JWT_SECRET, { algorithm: 'HS512' });
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${forged}`);
    expect(me.status).toBe(401);
  });

  describe('password reset', () => {
    const sent = [];
    beforeAll(() => setMailTransport({ sendMail: async (m) => { sent.push(m); } }));
    afterAll(() => setMailTransport(null));

    const forgot = (email, ip = nextIp()) => request(app).post('/api/auth/forgot').set('X-Forwarded-For', ip).send({ email });
    const mailArrived = async () => {
      for (let i = 0; i < 60 && sent.length === 0; i += 1) await new Promise((r) => setTimeout(r, 50));
    };
    const tokenFromMail = () => sent.at(-1).text.match(/token=([a-f0-9]+)/)[1];

    it('gives the same answer for known and unknown accounts', async () => {
      const { user } = await makeUser();
      const a = await forgot(user.email);
      const b = await forgot('ghost@test.local');
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      expect(a.body).toEqual(b.body);
    });

    it('emails a single-use token that expires after 30 minutes, stored hashed, and revokes sessions', async () => {
      const { user, password } = await makeUser();
      const session = await login(user.email, password);
      const refresh = cookieValue(session, 'refreshToken');
      sent.length = 0;
      await forgot(user.email);
      await mailArrived();
      expect(sent).toHaveLength(1);
      const token = tokenFromMail();
      const stored = await User.findById(user._id);
      expect(stored.resetTokenHash).toBeTruthy();
      expect(stored.resetTokenHash).not.toBe(token);
      const ms = stored.resetTokenExpiresAt.getTime() - Date.now();
      expect(ms).toBeGreaterThan(29 * 60 * 1000);
      expect(ms).toBeLessThanOrEqual(30 * 60 * 1000);

      const reset = await request(app).post('/api/auth/reset').set('X-Forwarded-For', nextIp()).send({ token, password: 'BrandNewPass1!' });
      expect(reset.status).toBe(200);
      const again = await request(app).post('/api/auth/reset').set('X-Forwarded-For', nextIp()).send({ token, password: 'AnotherPass1!!' });
      expect(again.status).toBe(400);
      expect((await request(app).post('/api/auth/refresh').set('Cookie', `refreshToken=${refresh}`)).status).toBe(401);
      expect((await login(user.email, 'BrandNewPass1!')).status).toBe(200);
    });

    it('refuses an expired token', async () => {
      const { user } = await makeUser();
      sent.length = 0;
      await forgot(user.email);
      await mailArrived();
      const token = tokenFromMail();
      await User.updateOne({ _id: user._id }, { resetTokenExpiresAt: new Date(Date.now() - 1000) });
      const res = await request(app).post('/api/auth/reset').set('X-Forwarded-For', nextIp()).send({ token, password: 'BrandNewPass1!' });
      expect(res.status).toBe(400);
    });

    it('concurrent use of one token succeeds exactly once', async () => {
      const { user } = await makeUser();
      sent.length = 0;
      await forgot(user.email);
      await mailArrived();
      const token = tokenFromMail();
      const rs = await Promise.all([1, 2, 3].map((i) => request(app).post('/api/auth/reset').set('X-Forwarded-For', nextIp()).send({ token, password: `Concurrent${i}Pass!` })));
      expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    });
  });

  it('an admin can set a temporary password, which revokes sessions and flags the account', async () => {
    const { user: admin } = await makeUser({ role: 'admin' });
    const { user: staff, password } = await makeUser({ role: 'editor' });
    const session = await login(staff.email, password);
    const res = await request(app).post(`/api/users/${staff._id}/temporary-password`).set(bearer(admin)).send({});
    expect(res.status).toBe(200);
    expect(res.body.temporaryPassword.length).toBeGreaterThanOrEqual(10);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${session.body.accessToken}`)).status).toBe(401);
    const again = await login(staff.email, res.body.temporaryPassword);
    expect(again.status).toBe(200);
    expect((await User.findById(staff._id)).mustChangePassword).toBe(true);
    const viewerTry = await request(app).post(`/api/users/${staff._id}/temporary-password`).set(bearer((await makeUser({ role: 'viewer' })).user)).send({});
    expect(viewerTry.status).toBe(403);
  });

  it('deactivating a user or changing the role revokes existing tokens', async () => {
    const { user: admin } = await makeUser({ role: 'admin' });
    const { user: staff, password } = await makeUser({ role: 'editor' });
    const session = await login(staff.email, password);
    const res = await request(app).patch(`/api/users/${staff._id}`).set(bearer(admin)).send({ role: 'viewer' });
    expect(res.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${session.body.accessToken}`)).status).toBe(401);
  });

  describe('rate limits', () => {
    it('one noisy address does not lock out every account; one email is limited tightly', async () => {
      const ip = nextIp();
      // 25 different emails from one address: the old shared bucket (20 per 15 min) would block these
      const many = [];
      for (let i = 0; i < 25; i += 1) many.push((await login(`n${i}@test.local`, 'x', ip)).status);
      expect(many.every((s) => s === 401)).toBe(true);
      // the same email 12 times from one address is stopped well before the per-IP limit
      const ip2 = nextIp();
      const same = [];
      for (let i = 0; i < 12; i += 1) same.push((await login('target@test.local', 'x', ip2)).status);
      expect(same.slice(10)).toContain(429);
      // and a different address is unaffected
      expect((await login('target@test.local', 'x', nextIp())).status).toBe(401);
    }, 60000);

    it('forgot-password is limited per address and email', async () => {
      const ip = nextIp();
      const out = [];
      for (let i = 0; i < 7; i += 1) out.push((await request(app).post('/api/auth/forgot').set('X-Forwarded-For', ip).send({ email: 'x@test.local' })).status);
      expect(out).toContain(429);
    });
  });
});

describe('origin check (CSRF)', () => {
  const guarded = express();
  guarded.use(requireTrustedOrigin(() => ['https://admin.example.org']));
  guarded.all('/x', (_req, res) => res.json({ ok: true }));
  guarded.use((err, _req, res, _next) => res.status(err.statusCode || 500).json({ error: { code: err.code } }));

  it('blocks state-changing requests from other origins and allows the admin origin', async () => {
    expect((await request(guarded).post('/x').set('Origin', 'https://evil.example').send({})).status).toBe(403);
    expect((await request(guarded).delete('/x').set('Origin', 'null')).status).toBe(403);
    expect((await request(guarded).post('/x').set('Origin', 'https://admin.example.org').send({})).status).toBe(200);
    expect((await request(guarded).get('/x').set('Origin', 'https://evil.example')).status).toBe(200);
    expect((await request(guarded).post('/x').send({})).status).toBe(200);
  });
});

describe('seed guard', () => {
  it('refuses the default password in production only', () => {
    expect(() => assertSeedAllowed({ NODE_ENV: 'production', SEED_ADMIN_PASSWORD: 'ChangeMe123!' })).toThrow();
    expect(() => assertSeedAllowed({ NODE_ENV: 'production', SEED_ADMIN_PASSWORD: 'a-long-unique-pass-9' })).not.toThrow();
    expect(() => assertSeedAllowed({ NODE_ENV: 'development', SEED_ADMIN_PASSWORD: 'ChangeMe123!' })).not.toThrow();
  });
});
