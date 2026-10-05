import { Router } from 'express';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { requireJson, jsonParser, validateShape } from '../middleware/body.js';
import { sendError } from '../middleware/errors.js';
import { addUser, isUniqueCollision } from '../db.js';
import { hashSecret } from '../password.js';

const USERNAME_PATTERN = /^[a-z0-9_]{3,32}$/;

const router = Router({ caseSensitive: true, strict: true });

router.post(
  '/admin/users',
  requireAuth,
  requireAdmin,
  requireJson,
  jsonParser,
  validateShape(['username', 'password'], {
    username: (value) => USERNAME_PATTERN.test(value),
    password: (value) => value.length >= 12 && value.length <= 128,
  }),
  async (req, res) => {
    const derived = await hashSecret(req.body.password);
    try {
      const result = addUser(req.body.username, derived.salt, derived.hash);
      res.status(201).json({
        id: Number(result.lastInsertRowid),
        username: req.body.username,
        role: 'user',
      });
    } catch (err) {
      if (isUniqueCollision(err)) {
        sendError(res, 409, 'conflict');
        return;
      }
      throw err;
    }
  },
);

export default router;
