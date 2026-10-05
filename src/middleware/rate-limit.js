import { sendError } from './errors.js';

const MAX_KEYS = 10000;
const PRUNE_INTERVAL_MS = 60000;

// Keys on the socket peer address; forwarded-for headers are not consulted.
export function peerAddress(req) {
  return req.socket.remoteAddress ?? 'unknown';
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

// Counts failed outcomes for a subject. A caller that presents a correct
// credential is answered before anything is counted, so one caller's failures
// never decide another caller's result. record() returns the number of seconds
// to wait once the subject is over its allowance, and 0 while it is under.
export function makeFailureCounter({ max, windowMs }) {
  const windows = new Map();
  startPruning(windows);

  return {
    record(key) {
      const now = Date.now();
      let window = windows.get(key);
      if (window === undefined || window.resetAt <= now) {
        window = openWindow(windows, key, now, windowMs);
      }
      window.count += 1;
      return window.count > max ? secondsUntil(window.resetAt, now) : 0;
    },
    clear(key) {
      windows.delete(key);
    },
  };
}
