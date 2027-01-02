# Development progress

| Stage | Planned commit | Completion and verification |
| --- | --- | --- |
| 01 | docs: define messenger scope and acceptance scenarios | 2026-12-24 · README reviewed (d5f4f44) |
| 02 | chore: bootstrap pnpm workspace and strict TypeScript | 2026-12-24 · Clean frozen install and strict typecheck on Windows |
| 03 | chore(infra): add local postgres and redis services | 2026-12-24 · Windows typecheck, both health checks and persistence across container recreation passed |
| 04 | feat(api): initialize NestJS and health probes | 2026-12-27 · Windows frozen install, typecheck, API build and Docker integration passed (ready 200/503/200, live 200 during outage) |
| 05 | feat(web): build responsive chat shell and themes | 2026-12-28 · Windows Edge 360/768/1440 navigation and theme persistence passed, frozen install, typecheck, build and Docker integration passed |
| 06 | ci: run lint typecheck tests and build | 2026-12-28 · Clean Linux container and Windows passed frozen install, lint, typecheck, Jest and build. Windows Docker and Edge passed. See PR checks for Ubuntu CI. |
| 07 | feat(db): add users sessions and demo seed | 2026-12-29 · Prisma validation, double migration and seed, session constraints, production seed rejection, lint, typecheck, Jest, build and Edge passed on Windows |
| 08 | feat(auth): register users and manage cookie sessions | 2026-12-29 · Windows lint, types, Jest, build, Edge and Docker passed including login, CSRF, rate limits and session revocation |
| 09 | feat(web): connect sign-in profile and device settings | 2026-12-30 · Windows lint, types, Jest, build, Docker integration and 4 Edge tests passed, including profile persistence and revocation across two contexts |
| 10 | feat(chats): create unique direct conversations | 2026-12-30 · Windows Prisma validation, lint, types, Jest, build, 4 Edge tests and Docker passed. Reciprocal requests produced one chat and two memberships. Nonmember access returned 404. |
| 11 | feat(messages): persist ordered messages and outbox | 2026-12-30 · Windows Prisma validation, lint, typecheck, Jest, build, 4 Edge tests and Docker passed including concurrent retries, conflicts and outbox rollback. |
| 12 | feat(api): paginate authorized chat history | 2027-01-02 · Windows lint, typecheck, Jest, build, 4 Edge tests and Docker passed including page boundaries, invalid cursors and membership restrictions. |
| 13 | feat(socket): authenticate clients and broadcast messages | Pending |
| 14 | feat(web): connect inbox composer and retry states | Pending |
| 15 | feat(sync): reconcile missed events on reconnect | Pending |
| 16 | feat(receipts): synchronize delivery read and unread counts | Pending |
| 17 | test(e2e): cover direct chat with two browser contexts | Pending |
| 18 | feat(groups): add membership periods and role permissions | Pending |
| 19 | feat(web): add group creation and member controls | Pending |
| 20 | feat(realtime): scale sockets and presence with redis | Pending |
| 21 | feat(chat): show expiring typing indicators | Pending |
| 22 | feat(messages): support replies and context navigation | Pending |
| 23 | feat(messages): synchronize emoji reactions | Pending |
| 24 | feat(messages): add versioned edits and soft deletion | Pending |
| 25 | feat(search): index and navigate visible messages | Pending |
| 26 | feat(worker): relay outbox events through RabbitMQ | Pending |
| 27 | feat(storage): validate private MinIO uploads | Pending |
| 28 | feat(web): attach files images and profile avatars | Pending |
| 29 | feat(voice): record normalize and play voice notes | Pending |
| 30 | feat(push): manage device subscriptions and notification jobs | Pending |
| 31 | feat(web): open messages from service worker notifications | Pending |
| 32 | feat(calls): implement authorized call state transitions | Pending |
| 33 | feat(calls): connect WebRTC audio with TURN fallback | Pending |
| 34 | feat(web): add video controls and call recovery | Pending |
| 35 | test(security): verify access revocation across transports | Pending |
| 36 | test(perf): benchmark sustained chat traffic | Pending |
| 37 | chore(ops): configure metrics backups and restore checks | Pending |
| 38 | chore(deploy): package production compose and HTTPS proxy | Pending |
| 39 | docs: publish demo walkthrough and architecture decisions | Pending |
