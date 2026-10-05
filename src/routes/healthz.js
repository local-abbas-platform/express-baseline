import { Router } from 'express';
import { readPrincipal } from '../middleware/auth.js';

// Liveness is anonymous; the release fields are added for an admin principal.
export function createHealthzRouter(release) {
  const router = Router({ caseSensitive: true, strict: true });

  router.get('/healthz', readPrincipal, async (req, res) => {
    if (req.principal !== null && req.principal.role === 'admin') {
      res.status(200).json({ ok: true, revision: release.revision, build: release.build });
      return;
    }
    res.status(200).json({ ok: true });
  });

  return router;
}
