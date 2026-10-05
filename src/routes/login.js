import { Router } from 'express';
import { makeLimiter, makeFailureCounter, clientAddress } from '../middleware/rate-limit.js';
import { requireJson, jsonParser, validateShape } from '../middleware/body.js';
import { sendError } from '../middleware/errors.js';
import { authenticate } from '../db.js';
import { issue, TOKEN_TTL_SECONDS } from '../token.js';

const USERNAME_PATTERN = /^[a-z0-9_]{3,32}$/;

// Bounds how many derivations one peer can start per minute, which on a single
// shared core is what limits the cost of this route.
const perAddress = makeLimiter({ max: 100, windowMs: 60000, keyFn: clientAddress });
const failures = makeFailureCounter({ max: 5, windowMs: 60000 });

const router = Router({ caseSensitive: true, strict: true });

router.post(
  '/login',
  perAddress,
  requireJson,
  jsonParser,
  validateShape({
    username: (value) => USERNAME_PATTERN.test(value),
    password: (value) => value.length >= 1 && value.length <= 128,
  }),
  async (req, res) => {
    const subject = req.body.username;

    // Checked before the credential is read, so a subject over its allowance is
    // refused without the supplied password being evaluated.
    const retryAfter = failures.retryAfter(subject);
    if (retryAfter > 0) {
      res.setHeader('Retry-After', String(retryAfter));
      sendError(res, 429, 'too_many_requests');
      return;
    }

    const principal = await authenticate(subject, req.body.password);
    if (principal === null) {
      failures.record(subject);
      res.setHeader('WWW-Authenticate', 'Bearer');
      sendError(res, 401, 'invalid_credentials');
      return;
    }

    failures.clear(subject);
    res.status(200).json({
      token: issue(principal.id),
      token_type: 'Bearer',
      expires_in: TOKEN_TTL_SECONDS,
    });
  },
);

export default router;
