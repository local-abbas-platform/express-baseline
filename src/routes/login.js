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
    // Keyed on the pair, so one caller's failures bound only that caller's
    // attempts against that account. Keying on the account alone cannot do
    // both: wherever the check sits, either a correct password is still
    // answered after the allowance is spent, or a stranger's failures refuse
    // the account holder.
    const key = `${subject}\u0000${clientAddress(req)}`;

    // A slot is taken before the credential is read, so the allowance bounds
    // how many passwords are evaluated rather than how they are labelled.
    const retryAfter = failures.reserve(key);
    if (retryAfter > 0) {
      res.setHeader('Retry-After', String(retryAfter));
      sendError(res, 429, 'too_many_requests');
      return;
    }

    const principal = await authenticate(subject, req.body.password);
    if (principal === null) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      sendError(res, 401, 'invalid_credentials');
      return;
    }

    failures.refund(key);
    res.status(200).json({
      token: issue(principal.id),
      token_type: 'Bearer',
      expires_in: TOKEN_TTL_SECONDS,
    });
  },
);

export default router;
