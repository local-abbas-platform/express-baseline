import { DatabaseSync } from 'node:sqlite';
import { hashSecret } from './password.js';

const db = new DatabaseSync(':memory:');

db.exec('PRAGMA foreign_keys = ON');
db.exec(`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('user','admin')),
    pw_salt BLOB NOT NULL,
    pw_hash BLOB NOT NULL,
    created_at INTEGER NOT NULL
  )
`);
db.exec(`
  CREATE TABLE orders (
    id INTEGER PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users(id),
    total_cents INTEGER NOT NULL
  )
`);

const INSERT_SEED_USER = db.prepare(
  'INSERT INTO users (id, username, role, pw_salt, pw_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)',
);
const INSERT_SEED_ORDER = db.prepare(
  'INSERT INTO orders (id, owner_id, total_cents) VALUES (?, ?, ?)',
);
const INSERT_USER = db.prepare(
  "INSERT INTO users (username, role, pw_salt, pw_hash, created_at) VALUES (?, 'user', ?, ?, ?)",
);
const SELECT_CREDENTIALS = db.prepare(
  'SELECT id, pw_salt, pw_hash FROM users WHERE username = ?',
);
const SELECT_PRINCIPAL = db.prepare(
  'SELECT id, username, role FROM users WHERE id = ?',
);
const SELECT_OWNED_ORDER = db.prepare(
  'SELECT id, owner_id, total_cents FROM orders WHERE id = ? AND owner_id = ?',
);

const SEED_USERS = [
  { id: 1, name: 'alice', role: 'user', source: 'KG_SEED_ALICE_PASSWORD' },
  { id: 2, name: 'bob', role: 'user', source: 'KG_SEED_BOB_PASSWORD' },
  { id: 3, name: 'carol', role: 'admin', source: 'KG_SEED_CAROL_PASSWORD' },
];

const SEED_ORDERS = [
  { id: 1001, owner: 1, total: 4250 },
  { id: 1002, owner: 2, total: 1999 },
];

export async function seed(seeds) {
  const now = Math.floor(Date.now() / 1000);
  for (const entry of SEED_USERS) {
    const derived = await hashSecret(seeds[entry.source]);
    INSERT_SEED_USER.run(entry.id, entry.name, entry.role, derived.salt, derived.hash, now);
  }
  for (const order of SEED_ORDERS) {
    INSERT_SEED_ORDER.run(order.id, order.owner, order.total);
  }
}

export function findCredentials(username) {
  return SELECT_CREDENTIALS.get(username) ?? null;
}

export function findPrincipal(id) {
  return SELECT_PRINCIPAL.get(id) ?? null;
}

export function findOwnedOrder(id, ownerId) {
  return SELECT_OWNED_ORDER.get(id, ownerId) ?? null;
}

export function addUser(username, salt, hash) {
  return INSERT_USER.run(username, salt, hash, Math.floor(Date.now() / 1000));
}

// node:sqlite surfaces a unique-index collision as this errcode.
export function isUniqueCollision(err) {
  return err !== null && typeof err === 'object' && err.errcode === 2067;
}
