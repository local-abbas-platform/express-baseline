import { Router } from 'express';
import { makeLimiter, peerAddress } from '../middleware/rate-limit.js';
import { requireJson, jsonParser, validateShape } from '../middleware/body.js';
import { sendError } from '../middleware/errors.js';
import { findCredentials } from '../db.js';
import { checkSecret } from '../password.js';
import { issue, TOKEN_TTL_SECONDS } from '../token.js';

const USERNAME_PATTERN = /^[a-z0-9_]{3,32}$/;

const perAddress = makeLimiter({ max: 10, windowMs: 60000, keyFn: peerAddress });
const perUsername = makeLimiter({ max: 5, windowMs: 60000, keyFn: (req) => req.body.username });

const router = Router({ caseSensitive: true, strict: true });

router.post(
  '/login',
  perAddress,
  requireJson,
  jsonParser,
  validateShape(['username', 'password'], {
    username: (value) => USERNAME_PATTERN.test(value),
    password: (value) => value.length >= 1 && value.length <= 128,
  }),
  perUsername,
  async (req, res) => {
    const row = findCredentials(req.body.username);
    // Same derivation cost on both branches.
    const accepted = await checkSecret(req.body.password, row);
    if (!accepted) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      sendError(res, 401, 'invalid_credentials');
      return;
    }
    res.status(200).json({
      token: issue(row.id),
      token_type: 'Bearer',
      expires_in: TOKEN_TTL_SECONDS,
    });
  },
);

export default router;
