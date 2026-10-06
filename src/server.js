import { createServer } from 'node:http';
import process from 'node:process';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { RESPONSE_HEADERS, responseHeaderLines } from './middleware/headers.js';
import { seed } from './db.js';
import { useKey } from './token.js';
import { trustPeers } from './middleware/rate-limit.js';

const config = loadConfig();
if (config.problems.length > 0) {
  console.error(`missing or malformed environment: ${config.problems.join(', ')}`);
  process.exit(1);
}

useKey(config.sessionKey);
trustPeers(config.trustedPeers);

const server = createServer(
  {
    insecureHTTPParser: false,
    headersTimeout: 10000,
    requestTimeout: 30000,
    keepAliveTimeout: 5000,
    // The timeouts above are evaluated on this sweep, which defaults to 30s and
    // would otherwise stretch each of them to several times its value.
    connectionsCheckingInterval: 1000,
  },
  createApp({ revision: config.revision, build: config.build }),
);
// Assigned after construction: createServer ignores it as an option.
server.maxHeadersCount = 100;

const CLIENT_ERROR_STATUS = new Map([
  ['HPE_HEADER_OVERFLOW', 431],
  ['ERR_HTTP_REQUEST_TIMEOUT', 408],
]);

const CLIENT_ERROR_BODIES = Object.freeze({
  400: '{"error":"bad_request"}',
  408: '{"error":"request_timeout"}',
  431: '{"error":"request_header_fields_too_large"}',
});

const CLIENT_ERROR_REASONS = Object.freeze({
  400: 'Bad Request',
  408: 'Request Timeout',
  431: 'Request Header Fields Too Large',
});

// Node answers some malformed requests itself, before express is reached.
// Those it delegates arrive here with a code, and are given the same body shape
// and header set as every other response. A request node has already answered
// arrives with no code; writing then would put a second response on the socket,
// so it is left alone.
server.on('clientError', (err, socket) => {
  const code = err?.code;
  if (typeof code !== 'string') return;

  const status = CLIENT_ERROR_STATUS.get(code) ?? (code.startsWith('HPE_') ? 400 : 0);
  if (status === 0) return;
  if (socket.destroyed || socket.writableEnded || !socket.writable) return;

  const body = CLIENT_ERROR_BODIES[status];
  socket.end(
    `HTTP/1.1 ${status} ${CLIENT_ERROR_REASONS[status]}\r\n` +
      responseHeaderLines() +
      'Content-Type: application/json; charset=utf-8\r\n' +
      `Content-Length: ${Buffer.byteLength(body)}\r\n` +
      'Connection: close\r\n\r\n' +
      body,
  );
});

// Without a listener node answers an unsupported Expect header itself, with no
// body and none of the standard headers.
server.on('checkExpectation', (req, res) => {
  const body = '{"error":"expectation_failed"}';
  res.writeHead(417, {
    ...RESPONSE_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    Connection: 'close',
  });
  res.end(body);
});

server.on('error', (err) => {
  console.error(`listener failed code=${err?.code ?? 'unknown'}`);
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  console.error(`uncaught name=${err?.name ?? 'Error'}`);
  process.exit(1);
});

process.on('unhandledRejection', (err) => {
  console.error(`unhandled name=${err?.name ?? 'Error'}`);
  process.exit(1);
});

process.on('SIGTERM', () => {
  server.close(() => {
    process.exit(0);
  });
  // close() stops accepting and also stops the sweep that reaps half-open
  // sockets, so idle connections are closed now and anything still in flight
  // is given a bounded grace period rather than holding the process open.
  server.closeIdleConnections();
  setTimeout(() => {
    server.closeAllConnections();
    process.exit(0);
  }, 5000).unref();
});

await seed(config.seeds);

server.listen(config.port, '::', () => {
  console.log(`listening on [::]:${config.port}`);
});
