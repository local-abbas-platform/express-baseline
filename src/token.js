import { createHmac, timingSafeEqual } from 'node:crypto';

const VERSION = 1;
const HEADER_PATTERN = /^Bearer ([A-Za-z0-9_-]{66})$/;
const CLAIM_BYTES = 17;
const MAC_BYTES = 32;
const ENVELOPE_BYTES = CLAIM_BYTES + MAC_BYTES;
export const TOKEN_TTL_SECONDS = 3600;

let signingKey = null;

export function useKey(key) {
  signingKey = key;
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

  const supplied_text = matched[1];
  const envelope = Buffer.from(supplied_text, 'base64url');
  if (envelope.length !== ENVELOPE_BYTES) return null;
  // The final character carries four bits the envelope does not use, so more
  // than one spelling decodes to the same bytes. Only the canonical one is read.
  if (envelope.toString('base64url') !== supplied_text) return null;
  if (envelope[0] !== VERSION) return null;

  const claims = envelope.subarray(0, CLAIM_BYTES);
  const supplied = envelope.subarray(CLAIM_BYTES);
  if (!timingSafeEqual(supplied, mac(claims))) return null;

  const expiry = claims.readBigUInt64BE(9);
  if (expiry <= BigInt(Math.floor(Date.now() / 1000))) return null;

  return Number(claims.readBigUInt64BE(1));
}
