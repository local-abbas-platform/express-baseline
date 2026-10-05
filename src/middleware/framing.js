import { sendError } from './errors.js';

// Refuses a request that carries both framing headers, or a transfer coding
// other than chunked.
export function framing(req, res, next) {
  const transfer = req.headers['transfer-encoding'];
  if (transfer !== undefined) {
    if (req.headers['content-length'] !== undefined) {
      sendError(res, 400, 'bad_request');
      return;
    }
    if (String(transfer).trim().toLowerCase() !== 'chunked') {
      sendError(res, 400, 'bad_request');
      return;
    }
  }
  next();
}
