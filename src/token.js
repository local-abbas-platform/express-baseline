import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Regenerated on every start, so a token is only ever read by the same process
// that issued it, and therefore by the same store it describes.
const INCARNATION = randomBytes(16);

const VERSION = 1;
// A 49-byte envelope is 392 bits spread over 66 base64url characters, so the
// final character's low four bits are always zero and only these four can end
// it. Requiring one of them admits exactly one spelling per envelope.
const HEADER_PATTERN = /^Bearer ([A-Za-z0-9_-]{65}[AQgw])$/;
const CLAIM_BYTES = 17;
const MAC_BYTES = 32;
const ENVELOPE_BYTES = CLAIM_BYTES + MAC_BYTES;
export const TOKEN_TTL_SECONDS = 3600;

let signingKey = null;

export function useKey(key) {
  signingKey = createHmac('sha256', key).update(INCARNATION).digest();
}

function mac(claims) {
  return createHmac('sha256', signingKey).update(claims).digest();
}

export function issue(userId) {
  const claims = Buffer.alloc(CLAIM_BYTES);
  claims[0] = VERSION;
  claims.writeBigUInt64BE(BigInt(userId), 1);
  claims.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS), 9);
  return Buffer.concat([claims, mac(claims)]).toString('base64url');
}

// Reads only the header value. Returns the user id, or null for any mismatch.
export function verify(headerValue) {
  if (typeof headerValue !== 'string') return null;
  const matched = HEADER_PATTERN.exec(headerValue);
  if (matched === null) return null;

  const envelope = Buffer.from(matched[1], 'base64url');
  if (envelope.length !== ENVELOPE_BYTES) return null;
  if (envelope[0] !== VERSION) return null;

  const claims = envelope.subarray(0, CLAIM_BYTES);
  const supplied = envelope.subarray(CLAIM_BYTES);
  if (!timingSafeEqual(supplied, mac(claims))) return null;

  const expiry = claims.readBigUInt64BE(9);
  if (expiry <= BigInt(Math.floor(Date.now() / 1000))) return null;

  const subject = claims.readBigUInt64BE(1);
  if (subject < 1n || subject > BigInt(Number.MAX_SAFE_INTEGER)) return null;

  return Number(subject);
}
