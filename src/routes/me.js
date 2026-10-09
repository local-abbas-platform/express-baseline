import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';

const router = Router({ caseSensitive: true, strict: true });

router.get('/me', requireAuth, async (req, res) => {
  res.status(200).json({
    id: req.principal.id,
    username: req.principal.username,
    role: req.principal.role,
  });
});

export default router;
