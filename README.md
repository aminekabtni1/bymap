# ByMap Backoffice

[![CI](https://github.com/aminekabtni1/bymap/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aminekabtni1/bymap/actions/workflows/ci.yml)
![Angular 22](https://img.shields.io/badge/Angular-22-7C3AED)
![Node.js 22](https://img.shields.io/badge/Node.js-22-287847)
![MongoDB 8](https://img.shields.io/badge/MongoDB-8-007A74)

**Mohamed Amine Kabtni** · ByMap PFE technical assessment · PRD-01

A staff console for handling reports about local posts in Tunisian cities. Five residents can flag the same post. An operator reviews it once, records a reason and closes all five reports together. An administrator can then inspect exactly what changed.

[Evaluator demo](docs/demo.md) · [Screenshots](docs/walkthrough.md) · [Architecture](docs/architecture.md) · [API examples](docs/api.md) · [Requirements](docs/requirements.md)

![The moderation queue with a reported post open for review](docs/screenshots/03-report.png)

## Run a local demo

Use a fresh clone, Docker with Compose v2 and Node.js 22.24.0. Start in the repository root. Leave ports 4200, 3000 and 27017 free. Docker installs application dependencies inside the images.

1. Generate a private `.env` from the example. This command refuses to overwrite an existing file. It enables synthetic seeding and creates independent random passwords and a signing key.

```sh
node -e "const fs=require('node:fs'),key=()=>require('node:crypto').randomBytes(32).toString('hex');const sample=fs.readFileSync('.env.example','utf8').replace('SEED_ENABLED=false','SEED_ENABLED=true').replace(/^(JWT_SIGNING_SECRET|SEED_ADMIN_PASSWORD|SEED_MODERATOR_PASSWORD)=$/gm,k=>k+key());fs.writeFileSync('.env',sample,{flag:'wx',mode:0o600})"
```

2. Start all services and check the initial fixture.

```sh
docker compose up --build -d --wait
docker compose exec -T api node apps/api/dist/scripts/seed.js --validate --initial
```

3. Open [localhost:4200/login](http://localhost:4200/login). In your local editor, read the matching password from `.env`. Sign in as **moderator** with `SEED_MODERATOR_PASSWORD` or **admin** with `SEED_ADMIN_PASSWORD`. Keep the file private.

Compose waits for a writable MongoDB primary, creates indexes and seeds once. Restarting preserves decisions, reservations and existing passwords. Use `docker compose stop` to pause. For a repeatable rehearsal with its own volume, follow the [demo guide](docs/demo.md) before making changes.

## What to try

Filter by status, reason or city. The queue starts with the oldest open reports. Choose **Review**, choose an action, type a required justification and confirm. These three clicks apply one decision to every open report on that post. A warning increments once. Removing a post retains its text for review.

| Capability                               | Moderator | Administrator |
| ---------------------------------------- | :-------: | :-----------: |
| Read reports, geography and statistics   |    Yes    |      Yes      |
| Dismiss, remove or warn                  |    Yes    |      Yes      |
| Suspend an author                        |    No     |      Yes      |
| Inspect read-only audit history          |    No     |      Yes      |
| Generate and inspect simulated campaigns |    No     |      Yes      |

Statistics count arrivals by creation date and handled reports by closure date in **Africa/Tunis**. The average weights each closed report equally. In a new seed, select **Last 90 days** to include all 30 completed seed days and today's actions. The localhost **Demo period** shortcut is pinned to a historical dataset.

![Daily report activity and city performance](docs/screenshots/06-statistics.png)

The optional campaign simulator targets active residents by city or zone. It defers quiet-hour requests to 08:00 and caps each recipient at two scheduled items per rolling 24 hours. It stores the plan and sends no notifications.

## Design and data

Angular 22 standalone components use lazy routes, reactive forms, SCSS and native SVG charts. nginx serves the production build and proxies `/api/v1` to a Node.js 22 and Express 5 modular monolith. The API uses strict TypeScript, Zod, Mongoose 9 and MongoDB 8. A single repository and process keep transaction boundaries easy to inspect.

| Collections                              | Key fields and relationships                                                                                                               |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `cities`, `zones`                        | Names and slugs. A zone belongs to one city.                                                                                               |
| `users`, `staff`                         | Residents have an alias, location, status and warnings. Operators have a username, role and Argon2id password hash.                        |
| `posts`, `reports`                       | A versioned post has an author, location, text and status. Reports reference the post, reporter, intake city, reason and closing decision. |
| `auditEvents`                            | Actor, time, action, target, reason, snapshots and private replay information.                                                             |
| `campaigns`, `planItems`, `plannerState` | Target and times, one outcome per recipient and a shared scheduling revision.                                                              |
| `seedMetadata`                           | Fixture marker and original date boundary.                                                                                                 |

The [synthetic fixture](docs/seed-data.md) creates **5 cities, 20 zones, 100 residents, 500 posts and 150 reports**. Initially 60 are open and 90 closed. See the [schema and indexes](docs/database.md).

## Local development and checks

Use Node 22.24.0, npm 11.21.3 and the same private environment. Stop the Compose API and web services before running their local equivalents. Leave MongoDB running.

```sh
docker compose stop api web
docker compose up -d --wait mongo
npm ci
npm run db:indexes
npm run db:seed
npm run db:validate
npm run dev
```

Angular listens on port 4200 and proxies to port 3000. Alternatively leave the full stack running and use `npm run preview` on port 4300. [Environment options](.env.example) include pool size, CORS origin, login limits and an optional exclusive seed date. Use the default local database address for seeding.

With the replica set running, Chrome installed, port 4313 free and `openapi-spec-validator==0.9.0` installed in a Python environment, run:

```sh
npm run format:check
npm run lint
npm run typecheck
npm run validate:openapi
npm run build
npm run verify:build
npm test
npm audit
npm audit --omit=dev
```

`npm test` runs Vitest and Supertest followed by Playwright and axe on isolated fixtures. [GitHub Actions](docs/ci.md) runs six checks covering quality, API integration, browser workflows, production builds, dependencies and a fresh Compose stack.

## Decisions and limits

- Version checks prevent competing decisions. Actor-scoped retry keys let a client recover a committed result after a lost response. See [moderation](docs/moderation.md) and [audit history](docs/audit.md).
- [Staff sessions](docs/authentication.md) use short-lived in-memory JWTs. Reloading requires sign-in. A signed-out token remains valid until expiry unless the account is disabled.
- A one-member replica set supports transactions without failover. Local database access and process-local throttles are development choices. Shared limits, replication and tested recovery come before horizontal rollout. See [trade-offs](docs/technical-decisions.md) and [scaling](docs/scalability.md).

[OpenAPI contract](contracts/ByMap-OpenAPI.yaml) · [Statistics](docs/statistics.md) · [Campaigns](docs/campaigns.md) · [Design system](docs/design-system.md) · [Benchmark results](docs/scalability.md#measured-local-workload)

## Sources and assets

The data and example posts are synthetic. The decorative Tunisia illustration is an original sketch. The visual reference is the [ByMap website](https://bymap.tn/en/). Locally bundled [Montserrat](https://fontsource.org/fonts/montserrat) and [Cairo](https://fontsource.org/fonts/cairo) use the SIL Open Font License 1.1. [Lucide icons](https://lucide.dev/license) carry ISC and MIT notices. See the [design references](docs/ByMap-UI.md) and [technical references](docs/architecture.md#references).

## Use of AI

I used ChatGPT and Codex to help design the architecture, implement frontend and backend features, generate synthetic examples, write and run automated tests, investigate failures, and prepare the documentation and screenshots.
