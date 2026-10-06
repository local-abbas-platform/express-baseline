import process from 'node:process';

const KEY_PATTERN = /^[0-9a-f]{64}$/;
const REVISION_PATTERN = /^[0-9a-f]{7,40}$/;
const BUILD_PATTERN = /^[A-Za-z0-9._/-]{1,64}$/;
const SEED_VARS = ['KG_SEED_ALICE_PASSWORD', 'KG_SEED_BOB_PASSWORD', 'KG_SEED_CAROL_PASSWORD'];
const PEER_PATTERN = /^[0-9a-f:.]{3,45}$/i;

// Collects the names of environment variables that are absent or malformed.
// server.js reports the list and exits before the listener is created.
export function loadConfig() {
  const problems = [];
  const env = process.env;

  const sessionKey = env.KG_SESSION_KEY;
  if (typeof sessionKey !== 'string' || !KEY_PATTERN.test(sessionKey)) {
    problems.push('KG_SESSION_KEY');
  }

  const seeds = {};
  for (const name of SEED_VARS) {
    const value = env[name];
    if (typeof value !== 'string' || value.length < 15 || value.length > 128) {
      problems.push(name);
    } else {
      seeds[name] = value;
    }
  }

  const rawPort = env.PORT;
  let port = 0;
  if (typeof rawPort !== 'string' || !/^[0-9]{2,5}$/.test(rawPort)) {
    problems.push('PORT');
  } else {
    port = Number(rawPort);
    if (port < 1 || port > 65535) problems.push('PORT');
  }

  // Addresses permitted to state which client a request came from. Anything
  // else is treated as the client itself, so an unlisted peer cannot choose a
  // rate-limit identity. Absent means trust nobody.
  const trustedPeers = (env.KG_TRUSTED_PROXY_PEERS ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => PEER_PATTERN.test(entry));

  return {
    problems,
    port,
    trustedPeers,
    sessionKey: problems.length === 0 ? Buffer.from(sessionKey, 'hex') : null,
    seeds,
    revision: REVISION_PATTERN.test(env.KG_REVISION ?? '') ? env.KG_REVISION : 'unknown',
    build: BUILD_PATTERN.test(env.KG_BUILD ?? '') ? env.KG_BUILD : 'unknown',
  };
}
