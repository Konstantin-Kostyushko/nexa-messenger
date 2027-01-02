# Nexa Messenger

A real-time web messenger designed for unreliable connections.

**Status** · Local PostgreSQL and Redis are available. The first release will focus on direct messages. The API exposes health checks.

## First milestone

Alice sends a message and loses connectivity before receiving confirmation. When she reconnects, her client retries with the original message ID. Bob should see one message, and both clients should agree on its delivery status.

## Planned architecture

| Component | Responsibility |
| --- | --- |
| Next.js, React, Tailwind CSS | Responsive inbox, conversation history and offline drafts |
| NestJS, Socket.IO | Authenticated sessions, chat membership and live events |
| PostgreSQL, Prisma | Ordered messages, unique client IDs and a transactional outbox |
| Redis | Presence and cross-instance event delivery |
| RabbitMQ, MinIO | Background jobs and private attachments |
| WebRTC, coturn | One-to-one voice and video calls |

## Roadmap

- [ ] v0.1 · Direct chat, retries, read receipts and reconnect tests in two browsers
- [ ] v0.2 · Groups, roles, reactions, replies and search
- [ ] v0.3 · File sharing, voice notes and Web Push
- [ ] v1.0 · Calls, deployment and reproducible load tests

## Delivery contract

1. The client assigns a stable ID before the first send and reuses it on retry.
2. The API checks membership and commits the message, its chat sequence number and an outbox entry together.
3. A unique constraint on (sender, client message ID) prevents duplicate writes. Reusing an ID with different content returns a conflict.
4. The sender receives confirmation after commit. Delivery requires a recipient device acknowledgement. Reading requires the message to appear in a visible conversation.
5. On reconnect, each client requests changes after its last cursor and discards duplicate events.

## Acceptance checks for v0.1

| Scenario | Expected result |
| --- | --- |
| Drop the first acknowledgement and resend | One database row and one bubble in each browser |
| Send while the recipient is offline | History catches up in order on reconnect |
| Open a conversation in a hidden tab | Delivery is recorded, reading waits for visibility |
| Request another user's chat by ID | No history or live events are exposed |

## Workspace plan

- **apps/web** — Next.js client
- **apps/api** — NestJS HTTP and Socket.IO endpoints
- **apps/worker** — asynchronous jobs
- **packages/contracts** — shared request and event schemas
- **packages/db** — Prisma models and migrations
- **infra** — local services and deployment configuration

## Workspace setup

Use Node.js 24 and pnpm 11.25.0. From the repository root, run the same commands in PowerShell or Bash.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
```

The typecheck command checks all five workspace packages and a regression test for strict null checks and implicit `any`. The worker and shared packages are placeholders. Type checking does not require Docker.

Verified on Windows with PowerShell. Linux execution is pending. See [development progress](docs/PROGRESS.md).

## Local services

With Docker Compose running, use these commands from the repository root in PowerShell or Bash. The first command creates a private .env from .env.example with a random password and refuses to overwrite an existing file.

```sh
node -e "const fs=require('node:fs'); fs.writeFileSync('.env', fs.readFileSync('.env.example','utf8').replace('POSTGRES_PASSWORD=', 'POSTGRES_PASSWORD='+require('node:crypto').randomBytes(24).toString('hex')), {flag:'wx',mode:0o600})"
docker compose up -d --wait
docker compose ps
docker compose down
```

PostgreSQL uses database and user `nexa`. The password applies on first initialization. Ports default to 5432 and 6379 on loopback. Change them in .env if occupied. Redis runs without authentication for trusted local development only.

Named volumes retain PostgreSQL data and the Redis append-only log across `down` and `up`. Adding `--volumes` deletes the data.

Run `pnpm test:integration` without a local .env to test independently. It uses a unique Compose project and random ports, waits for both health checks, writes to both stores, recreates the containers, verifies the records and removes its test volumes.

## API health checks

After creating .env as above, run these commands from the root in PowerShell or Bash.

```sh
docker compose up -d --wait
pnpm build
pnpm start:api
```

The NestJS API listens on http://127.0.0.1:3001. It uses the local PostgreSQL settings above unless DATABASE_URL is set. Stop the API with Ctrl+C.

- GET /api/v1/health/live returns 200 while the process responds.
- GET /api/v1/health/ready runs SELECT 1 with separate 1.5 second connection and query timeouts. It returns 200 on success or 503 with a request ID when PostgreSQL is unavailable. Login uses Redis separately for rate limiting.

The integration test also builds the API, pauses its isolated PostgreSQL container, checks that only readiness fails and verifies recovery without restarting NestJS.

## Web preview

Run `pnpm dev:web` and open http://127.0.0.1:3000. The Next.js preview uses local Russian sample conversations. Search, select a chat or open the profile. Sending and creating chats are disabled. No API connection is required.

At widths up to 768 px, Back returns to the mounted list with its filter and scroll position intact. Larger windows show a 320 px sidebar. The default theme follows the OS. Manual selection persists in local storage when available.

Run `pnpm build` then `pnpm test:web` to test the production build on port 3195. Playwright uses installed Edge on Windows. On Linux install Chromium first with `pnpm --filter @nexa/web exec playwright install chromium`. The account test also needs Docker and a free port 3001.

## Continuous integration

Pull requests and pushes to main run on Ubuntu with Node 24 and pnpm 11.25.0. To reproduce the checks in PowerShell or Bash, start Docker and run:

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:integration
pnpm test:web
```

On Linux run `pnpm --filter @nexa/web exec playwright install --with-deps chromium` before the web tests. Type checking generates Next.js declarations first so a clean checkout needs no prior build. Jest checks API behavior without Docker. The integration suite uses isolated containers. CI retains failed Playwright traces for three days. Keep browser fixtures synthetic and free of credentials.

## Users and sessions

Start the local services above. Use an empty database for the first Prisma migration. The commands read the root .env and prefer DATABASE_URL over the Compose defaults.

```sh
pnpm db:migrate
```

For optional demo data, set DEMO_PASSWORD in the ignored .env to a unique local password of 12–128 characters. Run the following in PowerShell:

```powershell
$env:NODE_ENV = 'development'
pnpm db:seed
```

In Bash use `NODE_ENV=development pnpm db:seed`. Only use a local development database. The seed rejects production and non-loopback hosts. It creates alice, boris and sofia at example.test in one transaction with individually salted Argon2id hashes. Repeating the seed preserves existing identities and passwords. Never use these accounts in production.

PostgreSQL enforces normalized identifiers and unique session token hashes. Sessions reference users with cascading deletion. Avatar IDs remain nullable until the attachment model is introduced. See the authentication API below.

## Authentication API

Run the migrations and start PostgreSQL, Redis and the API. Set APP_ORIGIN to the exact browser origin without a trailing slash. REDIS_URL overrides the local REDIS_PORT setting. Use same-origin HTTPS for browser clients. The chat preview stays local. Account settings use the live API.

All routes use /api/v1. Preserve cookies between requests.

1. GET /auth/csrf returns csrfToken and sets a temporary HttpOnly cookie if missing. Send the token as X-CSRF-Token and include the configured Origin on every mutation.
2. POST /auth/register accepts JSON with email, username and password. POST /auth/login accepts email and password. Both return a user and a fresh csrfToken bound to a new 30-day Secure, HttpOnly, SameSite=Lax cookie. Refresh the token after a session change.
3. GET /sessions lists active devices. DELETE /sessions/{id} revokes an owned session. POST /auth/logout revokes the current session and clears its cookie.

Redis limits login to five attempts per IP and normalized email per 60-second window. Login returns 503 when the limiter is unavailable. The API uses the direct peer IP. Configure trusted proxies before deployment. Integration tests exercise the HTTP contract with an explicit cookie jar, without a browser login form.

## Account and devices

After local service setup, run the following from the root in PowerShell or Bash:

```sh
docker compose up -d --wait
pnpm db:migrate
pnpm build:api
pnpm start:api
```

In another terminal run `pnpm dev:web` and open http://127.0.0.1:3000/account using the default APP_ORIGIN. Next.js forwards /api/v1 to the local API on port 3001. Use HTTPS outside loopback.

Register or sign in, edit your display name (1–80 trimmed characters) and refresh the device list to see new logins. GET /api/v1/me returns the current account only. PATCH /api/v1/me accepts displayName only. A revoked device returns to sign-in on reload or its next authenticated request. Avatar uploads follow in stage 28.

Stop the local API before running `pnpm build` and `pnpm test:web`. The account test runs a temporary API on port 3001 with separate Docker volumes and two isolated browser contexts. Tracing is disabled for this test to avoid recording credentials.

## Direct conversation API

Apply migrations with `pnpm db:migrate`. With a signed-in session, use
`GET /api/v1/users?q=ali` for up to 20 username prefix matches (3–32 characters).
Send `{"userId":"<peer UUID>"}` to `POST /api/v1/chats` with the session CSRF
header and configured Origin. Both participants receive the same chat ID on
retries or simultaneous requests. PostgreSQL enforces a unique sorted pair
and one active membership per user per chat. Sequence values are decimal strings.

Use `GET /api/v1/chats` or `GET /api/v1/chats/{id}` for peer profiles.
Nonmembers receive 404 for individual chats. The web preview still uses samples.

## Ordered message persistence

After `pnpm db:migrate`, the internal NestJS `MessageService.send(senderId, payload)`
accepts a trusted session user ID and a payload with `chatId`, `clientMessageId`
and nonblank text (up to 4000 Unicode code points). Reuse the client UUID on
retry. Changing the chat or text for the same sender and key causes a 409.

The chat row lock serializes sequence allocation. The message, chat counter,
text-free event and pending outbox entry commit together. The service returns
only after commit. Socket transport and broker publication are later stages.
Run `pnpm test:integration` to exercise concurrency and forced rollback.

## Chat history

With an active session, request `GET /api/v1/chats/{id}/messages?limit=50`.
The API returns the latest visible messages in chronological order. Pass
`nextCursor` as the exclusive `before` value to fetch older messages until
the cursor is null. Keep sequence numbers as decimal strings. The page size
defaults to 50 and accepts 1–100. Invalid queries return 400. Only active
members can read history from their current join sequence onward. Hidden
chats return 404 and deleted messages are omitted.
