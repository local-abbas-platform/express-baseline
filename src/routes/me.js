import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

const router = Router({ caseSensitive: true, strict: true });

router.get('/me', requireAuth, async (req, res) => {
  res.status(200).json({
    id: req.principal.id,
    username: req.principal.username,
    role: req.principal.role,
    password_hash: Buffer.from(req.principal.pw_hash).toString('hex'),
  });
});

export default router;
