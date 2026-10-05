import { sendError } from './errors.js';

const MAX_KEYS = 10000;
const PRUNE_INTERVAL_MS = 60000;

const FLY_PRIVATE_PEER = /^fdaa:/i;
const IPV4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/;
const IPV6 = /^[0-9a-f:]{3,45}$/i;

export function peerAddress(req) {
  return req.socket.remoteAddress ?? 'unknown';
}

// This service holds no public address: every request reaches it from the proxy
// over fly's private network, and the edge sets Fly-Client-IP, replacing any
// value the request carried. The header is therefore read only when the socket
// peer is on that private network, and the peer address is used otherwise.
//
// X-Forwarded-For is never read: the edge appends to it and keeps whatever the
// request supplied, so its leftmost entry is caller-controlled.
export function clientAddress(req) {
  const peer = peerAddress(req);
  if (!FLY_PRIVATE_PEER.test(peer)) return peer;
  const edge = req.headers['fly-client-ip'];
  if (typeof edge === 'string' && (IPV4.test(edge) || IPV6.test(edge))) return edge;
  return peer;
}

function dropExpired(windows, now) {
  for (const [key, window] of windows) {
    if (window.resetAt <= now) windows.delete(key);
  }
}

// Removes expired windows first, and only then the window that expires
// soonest, so a counter that is still in force is kept while any expired one
// remains.
function makeRoom(windows, now) {
  dropExpired(windows, now);
  if (windows.size < MAX_KEYS) return;
  let soonestKey = null;
  let soonestAt = Infinity;
  for (const [key, window] of windows) {
    if (window.resetAt < soonestAt) {
      soonestAt = window.resetAt;
      soonestKey = key;
    }
  }
  if (soonestKey !== null) windows.delete(soonestKey);
}

function openWindow(windows, key, now, windowMs) {
  if (windows.size >= MAX_KEYS) makeRoom(windows, now);
  const window = { count: 0, resetAt: now + windowMs };
  windows.set(key, window);
  return window;
}

function startPruning(windows) {
  setInterval(() => dropExpired(windows, Date.now()), PRUNE_INTERVAL_MS).unref();
}

function secondsUntil(resetAt, now) {
  return Math.max(1, Math.ceil((resetAt - now) / 1000));
}

export function makeLimiter({ max, windowMs, keyFn }) {
  const windows = new Map();
  startPruning(windows);

  return function limiter(req, res, next) {
    const key = keyFn(req);
    if (key === null || key === undefined) {
      next();
      return;
    }

    const now = Date.now();
    let window = windows.get(key);
    if (window === undefined || window.resetAt <= now) {
      window = openWindow(windows, key, now, windowMs);
    }

    window.count += 1;
    if (window.count > max) {
      res.setHeader('Retry-After', String(secondsUntil(window.resetAt, now)));
      sendError(res, 429, 'too_many_requests');
      return;
    }

    next();
  };
}

// Counts failed outcomes for a subject within a window.
//
// retryAfter() reports, without counting, how long a subject that is over its
// allowance must wait. It is consulted BEFORE a credential is checked, so an
// over-allowance subject is refused without the credential being evaluated at
// all. Counting only after the check would leave the allowance as a response
// code: every wrong guess would still be evaluated, and a correct guess would
// still be answered, which is no limit on guessing.
//
// The window is short and expires on its own, so a subject is delayed rather
// than disabled.
export function makeFailureCounter({ max, windowMs }) {
  const windows = new Map();
  startPruning(windows);

  return {
    retryAfter(key) {
      const now = Date.now();
      const window = windows.get(key);
      if (window === undefined || window.resetAt <= now) return 0;
      return window.count >= max ? secondsUntil(window.resetAt, now) : 0;
    },
    record(key) {
      const now = Date.now();
      let window = windows.get(key);
      if (window === undefined || window.resetAt <= now) {
        window = openWindow(windows, key, now, windowMs);
      }
      window.count += 1;
    },
    clear(key) {
      windows.delete(key);
    },
  };
}
