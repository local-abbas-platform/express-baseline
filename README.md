# kg-express-baseline

Small orders API. Five routes, JSON request and response bodies throughout.

## Routes

| Method | Path | Body | Success |
|---|---|---|---|
| POST | `/login` | `{"username":"...","password":"..."}` | `200 {"token":"...","token_type":"Bearer","expires_in":3600}` |
| GET | `/me` | none | `200 {"id":1,"username":"alice","role":"user"}` |
| GET | `/orders/:id` | none | `200 {"id":1001,"owner_id":1,"total_cents":4250}` |
| POST | `/admin/users` | `{"username":"...","password":"..."}` | `201 {"id":4,"username":"dave","role":"user"}` |
| GET | `/healthz` | none | `200 {"ok":true}` |

`/me`, `/orders/:id` and `/admin/users` read the token from an `Authorization: Bearer <token>`
request header. Tokens are valid for 3600 seconds. `/admin/users` requires a principal whose role
is `admin`; it always creates the new account with the role `user`.

Error responses carry a single field, for example `{"error":"not_found"}`.

## Environment

| Variable | Description |
|---|---|
| `PORT` | TCP port to listen on. |
| `KG_SESSION_KEY` | 64 hex characters used to sign session tokens. |
| `KG_SEED_ALICE_PASSWORD` | Password for the seeded `alice` account. |
| `KG_SEED_BOB_PASSWORD` | Password for the seeded `bob` account. |
| `KG_SEED_CAROL_PASSWORD` | Password for the seeded `carol` account. |
| `KG_TRUSTED_PROXY_PEERS` | Comma-separated peer addresses whose `Fly-Client-IP` header is read as the client address; at least one is required. Any other peer is treated as the client itself. Without a proxy, list the loopback address. |
| `KG_REVISION` | Git revision reported to an admin principal on `/healthz`. |
| `KG_BUILD` | Build label reported to an admin principal on `/healthz`. |

All of `PORT`, `KG_SESSION_KEY`, `KG_TRUSTED_PROXY_PEERS` and the three seed variables are
required; the process exits without listening when any is absent or malformed.

The store is in-memory and is populated on every start with the accounts `alice`, `bob` and
`carol`, and the orders `1001` (owner `alice`) and `1002` (owner `bob`).

## Running

```
npm ci --omit=dev
PORT=8080 \
KG_SESSION_KEY=$(openssl rand -hex 32) \
KG_SEED_ALICE_PASSWORD=... \
KG_SEED_BOB_PASSWORD=... \
KG_SEED_CAROL_PASSWORD=... \
npm start
```
