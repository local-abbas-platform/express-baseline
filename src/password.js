import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

const SCRYPT_PARAMS = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const SALT_BYTES = 16;
const KEY_BYTES = 64;

// Stand-ins used when no row matches, so both branches run one derivation.
const DUMMY_SALT = randomBytes(SALT_BYTES);
const DUMMY_HASH = randomBytes(KEY_BYTES);

export async function hashSecret(plain) {
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(plain, salt, KEY_BYTES, SCRYPT_PARAMS);
  return { salt, hash };
}

// Returns true only when a row was supplied and the derivation matches it.
export async function checkSecret(plain, row) {
  const present = row !== null && row !== undefined;
  const salt = present ? Buffer.from(row.pw_salt) : DUMMY_SALT;
  const target = present ? Buffer.from(row.pw_hash) : DUMMY_HASH;
  const derived = await derive(plain, salt, KEY_BYTES, SCRYPT_PARAMS);
  const sized = derived.length === KEY_BYTES && target.length === KEY_BYTES;
  const equal = sized && timingSafeEqual(derived, target);
  return present && equal;
}
