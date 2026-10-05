import { Router } from 'express';
import { makeLimiter, makeFailureCounter, peerAddress } from '../middleware/rate-limit.js';
import { requireJson, jsonParser, validateShape } from '../middleware/body.js';
import { sendError } from '../middleware/errors.js';
import { authenticate } from '../db.js';
import { issue, TOKEN_TTL_SECONDS } from '../token.js';

const USERNAME_PATTERN = /^[a-z0-9_]{3,32}$/;

// Bounds how many derivations one peer can start per minute, which on a single
// shared core is what limits the cost of this route.
const perAddress = makeLimiter({ max: 100, windowMs: 60000, keyFn: peerAddress });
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
    const principal = await authenticate(req.body.username, req.body.password);
    if (principal !== null) {
      failures.clear(req.body.username);
      res.status(200).json({
        token: issue(principal.id),
        token_type: 'Bearer',
        expires_in: TOKEN_TTL_SECONDS,
      });
      return;
    }

    const retryAfter = failures.record(req.body.username);
    if (retryAfter > 0) {
      res.setHeader('Retry-After', String(retryAfter));
      sendError(res, 429, 'too_many_requests');
      return;
    }

    res.setHeader('WWW-Authenticate', 'Bearer');
    sendError(res, 401, 'invalid_credentials');
  },
);

export default router;
