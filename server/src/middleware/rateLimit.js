import rateLimit from 'express-rate-limit';

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, please slow down.' } }
});

const emailKey = (req) => String(req.body?.email ?? '').toLowerCase().trim().slice(0, 200);

function chain(...limiters) {
  return (req, res, next) => {
    let i = 0;
    const step = (err) => {
      if (err || i >= limiters.length) return next(err);
      return limiters[i++](req, res, step);
    };
    step();
  };
}

const loginMessage = { error: { code: 'TOO_MANY_LOGINS', message: 'Too many login attempts. Please wait 15 minutes.' } };

/**
 * Login: a wide per-IP bucket (so one noisy address cannot be used to lock everyone out when
 * several staff share an office or proxy address) plus a tight per-IP+email bucket.
 */
export const loginLimiter = chain(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: loginMessage
  }),
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${req.ip}|${emailKey(req)}`,
    message: loginMessage
  })
);

/** Password reset / forgot: tight on address+email, loose on IP. */
export const resetLimiter = chain(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } }
  }),
  rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `${req.ip}|${emailKey(req) || String(req.body?.token ?? '').slice(0, 12)}`,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } }
  })
);

export const publicFormLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many form submissions. Please try again later.' } }
});
