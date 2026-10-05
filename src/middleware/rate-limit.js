import { sendError } from './errors.js';

const MAX_KEYS = 10000;

// Keys on the socket peer address; forwarded-for headers are not consulted.
export function peerAddress(req) {
  return req.socket.remoteAddress ?? 'unknown';
}

export function makeLimiter({ max, windowMs, keyFn }) {
  const windows = new Map();

  const prune = () => {
    const now = Date.now();
    for (const [key, window] of windows) {
      if (window.resetAt <= now) windows.delete(key);
    }
  };
  setInterval(prune, 60000).unref();

  return function limiter(req, res, next) {
    const key = keyFn(req);
    if (key === null || key === undefined) {
      next();
      return;
    }

    const now = Date.now();
    let window = windows.get(key);
    if (window === undefined || window.resetAt <= now) {
      if (windows.size >= MAX_KEYS) {
        const oldest = windows.keys().next();
        if (!oldest.done) windows.delete(oldest.value);
      }
      window = { count: 0, resetAt: now + windowMs };
      windows.set(key, window);
    }

    window.count += 1;
    if (window.count > max) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((window.resetAt - now) / 1000))));
      sendError(res, 429, 'too_many_requests');
      return;
    }

    next();
  };
}
