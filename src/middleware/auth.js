import { verify } from '../token.js';
import { findPrincipal } from '../db.js';
import { sendError } from './errors.js';

// Reads the credential from the Authorization header only.
function principalFrom(req) {
  const userId = verify(req.headers.authorization);
  if (userId === null) return null;
  return findPrincipal(userId);
}

export function requireAuth(req, res, next) {
  const principal = principalFrom(req);
  if (principal === null) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    sendError(res, 401, 'unauthorized');
    return;
  }
  req.principal = principal;
  next();
}

export function requireAdmin(req, res, next) {
  if (req.principal.role !== 'admin') {
    sendError(res, 403, 'forbidden');
    return;
  }
  next();
}

// Resolves a principal when one is presented and continues either way.
export function readPrincipal(req, res, next) {
  req.principal = principalFrom(req);
  next();
}
