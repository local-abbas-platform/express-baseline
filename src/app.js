import express from 'express';
import { responseHeaders } from './middleware/headers.js';
import { framing } from './middleware/framing.js';
import { makeLimiter, peerAddress } from './middleware/rate-limit.js';
import { sendError, errorHandler } from './middleware/errors.js';
import loginRouter from './routes/login.js';
import meRouter from './routes/me.js';
import ordersRouter from './routes/orders.js';
import adminUsersRouter from './routes/admin-users.js';
import { createHealthzRouter } from './routes/healthz.js';

const METHODS_BY_PATH = new Map([
  ['/login', 'POST'],
  ['/me', 'GET, HEAD'],
  ['/healthz', 'GET, HEAD'],
  ['/admin/users', 'POST'],
]);

const ORDER_PATH_PATTERN = /^\/orders\/[^/]+$/;

function allowedMethods(path) {
  const direct = METHODS_BY_PATH.get(path);
  if (direct !== undefined) return direct;
  if (ORDER_PATH_PATTERN.test(path)) return 'GET, HEAD';
  return undefined;
}

export function createApp(release) {
  const app = express();

  app.set('env', 'production');
  app.set('query parser', false);
  app.set('case sensitive routing', true);
  app.set('strict routing', true);
  app.set('etag', false);
  app.disable('x-powered-by');

  app.use(responseHeaders);
  app.use(framing);
  // Liveness is exempt: every client shares one peer address behind the proxy,
  // so a counted health check could be refused and the machine replaced.
  app.use(
    makeLimiter({
      max: 1200,
      windowMs: 60000,
      keyFn: (req) => (req.path === '/healthz' ? null : peerAddress(req)),
    }),
  );

  // Resolves the permitted methods before any router runs, so a router never
  // answers OPTIONS on its own.
  app.use((req, res, next) => {
    const allow = allowedMethods(req.path);
    if (allow === undefined) {
      next();
      return;
    }
    if (allow.split(', ').includes(req.method)) {
      next();
      return;
    }
    res.setHeader('Allow', allow);
    sendError(res, 405, 'method_not_allowed');
  });

  app.use(loginRouter);
  app.use(meRouter);
  app.use(ordersRouter);
  app.use(adminUsersRouter);
  app.use(createHealthzRouter(release));

  // Terminal handler: the path matched no route.
  app.use((req, res) => {
    sendError(res, 404, 'not_found');
  });

  app.use(errorHandler);

  return app;
}
