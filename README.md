# ByMap Backoffice

[![CI](https://github.com/aminekabtni1/bymap/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aminekabtni1/bymap/actions/workflows/ci.yml)

Steps 1–13 provide the application shell, operational probes, database models, synthetic demo data, staff login, role-based authorization, moderation, statistics, administrator audit history and campaign simulations.

## Prerequisites

Use Docker Compose v2 and Node 22.24 with npm 11. Run `npm ci` from the root before using the key helper. For a temporary compatible shell on older Node installations use `npx -y -p node@22.24.0 -p npm@11.21.3 -c "pwsh"` on Windows. Browser tests use Chrome and reserve port 4313. With MongoDB running, `npm run benchmark` builds and removes a separate synthetic fixture. See [quality review](docs/quality-review.md).

## Continuous integration

Six independent checks cover code quality, API integration, browser accessibility and workflows, production builds, dependency audits and a disposable Docker stack. Run `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run validate:openapi`, `npm run build`, `npm run verify:build`, `npm test` and `npm audit` locally. See [CI setup and troubleshooting](docs/ci.md) for Python, browser and replica-set prerequisites and isolated smoke tests.

## Sign in and review reports

1. Complete Authentication setup and Local demo data below. Use the credentials associated with the existing database if the volume was already seeded.
2. Start `docker compose up --build -d --wait`. Open [ByMap Backoffice](http://localhost:4200/login). For Angular hot reload alongside Docker, run `npm run preview` and open [development login](http://localhost:4300/login).
3. Sign in with a seeded administrator or moderator account. The /reports workspace starts with the 25 oldest open reports. Filter by status, reason and city, then use Review to inspect an original post. Both roles see only implemented pages.
4. Open Account and choose Sign out. A refresh or 15-minute expiry also requires a fresh sign-in. See [authentication](docs/authentication.md) for session limits, proxy behavior and tests.

The dotted Tunisia illustration is an original decorative sketch, without imported geographic data. The design references the [public ByMap homepage](https://bymap.tn/en/).

## Authentication setup

Create a private .env from .env.example if none exists. Preserve existing credentials. Set JWT_SIGNING_SECRET to a random 32-byte key in hexadecimal. From the repository root this command fills a blank or missing entry without displaying it or replacing a configured value.

```sh
node -e "const fs=require('node:fs'),f='.env',s=fs.readFileSync(f,'utf8');if(!require('dotenv').parse(s).JWT_SIGNING_SECRET){const line='JWT_SIGNING_SECRET='+require('node:crypto').randomBytes(32).toString('hex');fs.writeFileSync(f,/^JWT_SIGNING_SECRET=/m.test(s)?s.replace(/^JWT_SIGNING_SECRET=.*$/m,line):s+'\n'+line+'\n')}"
```

JWT_ISSUER and JWT_AUDIENCE default to bymap-api and bymap-staff. LOGIN_IP_LIMIT and LOGIN_ACCOUNT_LIMIT default to 30 and 8 attempts per LOGIN_WINDOW_MS (900000 milliseconds). TRUSTED_PROXY_IP is set only by Compose. See [authentication](docs/authentication.md) for the permission matrix, JWT lifecycle, errors and deployment notes.

Configure the demo accounts below before first startup. After starting Compose, this Node 22 command tests the seeded administrator through nginx and prints only status, role and lifetime. Change admin to moderator and SEED_ADMIN_PASSWORD to SEED_MODERATOR_PASSWORD to test the second account. Use port 3000 for direct API access. Each attempt appends an audit record.

```sh
node --env-file=.env -e "fetch('http://127.0.0.1:4200/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:process.env.SEED_ADMIN_PASSWORD})}).then(async r=>{const s=await r.json();console.log(r.status,s.role,s.expiresIn)})"
```

## Development

Run `docker compose up --build` and open http://localhost:4200. The local single-member MongoDB replica set stores data in a named volume and has no failover or authentication. Keep it on a trusted development machine. Use `docker compose down` to stop without deleting data.

For hot reload use Node 22.24 and npm 11. Stop the full stack first, then run:

```sh
npm ci
docker compose up -d --wait mongo
npm run db:indexes
npm run dev
```

Use `npm run dev:api` or `npm run dev:web` to start one workspace. The dev proxy targets port 3000. Copy .env.example to .env for optional overrides. Update apps/web/proxy.json if changing the local API port. Compose uses its internal database address and container port 3000.

GET /api/v1/health checks HTTP liveness. GET /api/v1/ready checks for a writable replica-set primary and returns 503 during outages. Both work through the Angular proxy and nginx. The host connection uses directConnection because Compose advertises the internal hostname mongo.

Run `npm run format`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. Supertest injects the readiness probe so failure tests need no database. The integration suites need a local writable MongoDB replica set. Run `docker compose up -d --wait mongo` if it is stopped.

## Database

Run `npm run db:indexes` after MongoDB is ready. Docker does this automatically before API startup. Repeating initialization preserves records and existing indexes. The integration suite requires a writable replica set and removes only its own randomly named test database. See [database models and indexes](docs/database.md) for relationships, validation and transaction rules.

## Local demo data

Before the first demo startup, copy .env.example to .env if needed. Set SEED_ENABLED=true and set distinct private SEED_ADMIN_PASSWORD and SEED_MODERATOR_PASSWORD values (12 or more characters each). Keep the file local. Compose performs initialization automatically with `docker compose up --build`. For local Node development run `npm run db:seed` after MongoDB starts, then `npm run db:validate`. The admin and moderator accounts are stored with Argon2id hashes. Rerunning preserves existing credentials and decisions. See [seed data](docs/seed-data.md) for stable interview IDs and validation modes.

## Three-click moderation demonstration

Sign in and open /reports. Choose Review on report #000091 and select Remove post. The justification field receives focus automatically. Type a reason and check that the button says five reports will close. Submitting writes a permanent decision, so stop before the third click on the original demo database.

To execute all three clicks safely, start Docker Compose, install the workspace dependencies and run `npm exec -w apps/web -- playwright test tests/moderation.spec.ts --grep "A: three clicks" --headed` from the root with Chrome installed. This uses a disposable database and verifies the change from 60 to 55 open reports. Read [the workflow and recovery notes](docs/moderation.md#angular-review-workspace) before retrying an interrupted action.

## Moderation API

With the stack running, authenticate using the login endpoint above. Supply the returned Bearer token in the Authorization header. GET /api/v1/geography supplies the filter catalogue. GET /api/v1/reports returns the oldest open reports. GET /api/v1/reports/{reportId} supplies the current post version and permitted actions. POST /api/v1/reports/{reportId}/decisions takes an Idempotency-Key UUID and a JSON action, reason and expectedVersion.

Decisions persist across restarts and affect every open report for the post. Run `npm run test` to exercise the interview scenarios on isolated databases. Keep the development copy for read-only rehearsal. See [moderation](docs/moderation.md) for examples, transaction diagrams, query plans and retry rules. The [OpenAPI contract](contracts/ByMap-OpenAPI.yaml) covers the implemented endpoints.

## Audit history

Administrators can call `GET /api/v1/audit` with the existing staff Bearer token. Use `?kind=moderation&limit=25` for recent decisions or add an actorId. Pass nextCursor as cursor with unchanged filters. Each successful read appends one access event after page selection. The API has no audit mutation route. See [audit architecture, query plans and dependency review](docs/audit.md).

Install the root lockfile with `npm ci`. Step 6 uses Mongoose 9.13.6 and MongoDB driver 7.9.1 with the existing Node 22 and TypeScript toolchain. Run `npm audit --omit=dev` for production dependencies and `npm audit` for the full toolchain. Recheck both reports whenever updating the lockfile.

## Statistics

Administrators and moderators can call `GET /api/v1/stats?from=2026-11-24&to=2026-12-24` with a bearer token. Choose 1–90 Africa/Tunis days, excluding the end date. Optionally add cityId. See [statistics](docs/statistics.md) for metrics and measured query plans.

## Angular design preview

Run `npm run preview` from the root and open [the local design preview](http://localhost:4300/ui-preview). Docker stays on port 4200. This development route uses fictional examples without signing in or calling the API. See [design system](docs/design-system.md) for usage and browser tests.

## References

See docs/ByMap-UI.md and docs/ByMap-System-Design.md. Fonts are bundled locally through Fontsource [Montserrat](https://fontsource.org/fonts/montserrat) and [Cairo](https://fontsource.org/fonts/cairo) (SIL OFL 1.1). The icon set comes from [Lucide](https://lucide.dev/license) (ISC and MIT).

## Data model

Cities contain zones. Residents author posts and file reports. Staff decisions close all open reports on one post and link them to an audit event. Simulated campaigns store recipient plans and a shared planner revision. See [schema and relationships](docs/database.md) and [simulation constraints](docs/campaigns.md).

## Use of AI

OpenAI Codex read the project references, generated the Steps 1–14 code, multilingual fixtures, tests, tooling and setup instructions, and assisted with verification.

## Interview walkthrough

Open /stats as either role and select **Demo period** on localhost. For the original fixture, 24 November through 23 December 2026 gives 150 arrivals and 90 closures. See [statistics](docs/statistics.md) for period selection. Open /audit as an administrator to inspect [audit history](docs/audit.md).

Run the complete interactive regression on a disposable replica-set database with `npm run test:web`. The interview test in apps/web/tests/insights.spec.ts starts the real Express routes and the seeded March 2025 fixture. The controlled decision date is 1 April 2025. Never submit the rehearsal against the original development database.

1. As moderator, open Statistics and choose Last 90 days. Confirm 150 received, 90 handled and 13 handled in Sousse.
2. In Moderation review the oldest Scenario A report, choose Remove post, type a justification and submit. Five reports close together.
3. Return to Statistics and repeat the period. Expect 150 received, 95 handled and 18 handled in Sousse. Direct audit navigation returns the moderator to Moderation.
4. Sign out and enter as administrator. In Audit History select Moderation and open the latest removal. Compare the exact reason, published → removed, five → zero open reports and version zero → one. The test checks all five decision references, one event and database integrity.

Codex assisted with the Angular pages, calculations, browser tests, documentation and screenshot review.

## Simulated notification campaigns

After `docker compose up --build -d --wait`, open /campaigns as an administrator. For a local API run `npm run db:indexes` first. Choose one city or zone and a future Tunis time. No real notifications are sent. Review stored plans from Audit History. Use the isolated five-plan rehearsal in [campaigns](docs/campaigns.md) to avoid reserving slots in the development database.

Codex assisted with the simulator, scheduling logic, tests, documentation and visual checks.
