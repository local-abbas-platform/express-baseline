import { createServer } from 'node:http';
import process from 'node:process';
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { seed } from './db.js';
import { useKey } from './token.js';

const config = loadConfig();
if (config.problems.length > 0) {
  console.error(`missing or malformed environment: ${config.problems.join(', ')}`);
  process.exit(1);
}

useKey(config.sessionKey);

const server = createServer(
  {
    insecureHTTPParser: false,
    headersTimeout: 10000,
    requestTimeout: 30000,
    keepAliveTimeout: 5000,
    maxHeadersCount: 100,
  },
  createApp({ revision: config.revision, build: config.build }),
);
server.maxRequestsPerSocket = 1000;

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
});

await seed(config.seeds);

server.listen(config.port, '::', () => {
  console.log(`listening on [::]:${config.port}`);
});
