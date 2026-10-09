import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { sendError } from '../middleware/errors.js';
import { findOwnedOrder } from '../db.js';

const ORDER_ID_PATTERN = /^[1-9][0-9]{0,8}$/;

const router = Router({ caseSensitive: true, strict: true });

router.get('/orders/:id', requireAuth, async (req, res) => {
  if (!ORDER_ID_PATTERN.test(req.params.id)) {
    sendError(res, 400, 'bad_request');
    return;
  }

  const order = findOwnedOrder(Number(req.params.id), req.principal.id);
  if (order === null) {
    sendError(res, 404, 'not_found');
    return;
  }

  res.status(200).json({
    id: order.id,
    owner_id: order.owner_id,
    total_cents: order.total_cents,
  });
});

export default router;
