import { sendError } from './errors.js';

const MAX_KEYS = 10000;
const PRUNE_INTERVAL_MS = 60000;

const IPV4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/;
const IPV6 = /^[0-9a-f:]{3,45}$/i;

let trustedPeers = new Set();

// Only these exact peers may state which client a request came from. Sharing a
// private network with this service is not sufficient: every app on that
// network has an address from the same range, so a range test would let any of
// them choose a rate-limit identity.
export function trustPeers(addresses) {
  trustedPeers = new Set((addresses ?? []).map((entry) => String(entry).toLowerCase()));
}

export function peerAddress(req) {
  return req.socket.remoteAddress ?? 'unknown';
}

// X-Forwarded-For is never read: the edge appends to it and keeps whatever the
// request supplied, so its leftmost entry is caller-controlled.
export function clientAddress(req) {
  const peer = peerAddress(req);
  if (!trustedPeers.has(peer.toLowerCase())) return peer;
  const stated = req.headers['fly-client-ip'];
  if (typeof stated === 'string' && (IPV4.test(stated) || IPV6.test(stated))) return stated;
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

// Counts failed outcomes for a key within a window.
//
// reserve() consults the allowance and consumes one slot in the same
// synchronous step, with no await between the two, so concurrent requests
// cannot all observe an under-threshold count before any of them records.
// Checking without consuming leaves the allowance as a response code: every
// guess is still evaluated and a correct one still answered.
//
// refund() returns the slot when the attempt turns out to be legitimate, so a
// valid credential never spends the allowance it passed through.
//
// The window is short and expires on its own.
export function makeFailureCounter({ max, windowMs }) {
  const windows = new Map();
  startPruning(windows);

  return {
    // Returns 0 when a slot was taken, or the seconds to wait when the
    // allowance is already spent. Check and consume are one step.
    reserve(key) {
      const now = Date.now();
      let window = windows.get(key);
      if (window === undefined || window.resetAt <= now) {
        window = openWindow(windows, key, now, windowMs);
      }
      if (window.count >= max) return secondsUntil(window.resetAt, now);
      window.count += 1;
      return 0;
    },
    refund(key) {
      windows.delete(key);
    },
  };
}
