# Continuous integration

[CI runs](https://github.com/aminekabtni1/bymap/actions/workflows/ci.yml) start on pushes to main, pull requests targeting main and manual dispatch. A newer run cancels an older run for the same event and ref. The workflow grants contents read access only. Checkout does not persist credentials.

```mermaid
flowchart LR
  Event[Push, pull request or dispatch] --> Q[Code Quality]
  Event --> A[Backend Integration Tests]
  Event --> W[Frontend Browser Tests]
  Event --> B[Production Build]
  Event --> S[Dependency Security]
  Event --> D[Docker Integration]
  A --> AM[Private rs0 and transaction tests]
  W --> WM[Private rs0 and headless Chromium]
  D --> DM[Private seeded Compose stack]
```

## Required checks

All six jobs run independently on fresh Ubuntu 24.04 runners. Each checks out the same revision, sets up Node 22.24.0 and npm 11.21.3, caches npm downloads using package-lock.json and installs both workspaces with npm ci. No job consumes another job's artifacts.

| Check                     | What fails the job                                                                                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code Quality              | Prettier drift, ESLint, strict TypeScript or invalid OpenAPI                                                                                          |
| Backend Integration Tests | Replica-set or transaction probe failure, Vitest or Supertest failures including concurrency and rollback                                             |
| Frontend Browser Tests    | Production web build, Playwright scenarios, keyboard and axe checks in bundled headless Chromium                                                      |
| Production Build          | Either workspace build, Angular budget errors, missing entry points or development samples in browser JavaScript                                      |
| Dependency Security       | Low or more severe npm findings in the complete or production tree, or audit command errors. Both reports run even when the first audit finds issues. |
| Docker Integration        | Image build, initialization, direct and proxied health, readiness, UI, preview exclusion, role checks, statistics or initial database integrity       |

Recommend requiring these six exact job names on main after their first hosted run. Keep PR review enabled. Weekly Dependabot proposals cover the root npm workspaces, action pins and Docker images. Review coordinated upgrades and advisory chains before merging. No automatic merges or deployment steps are configured.

## Database and secrets

The database action generates and masks three independent 32-byte hex values. The API uses its signing key for JWT and scoped cursors. The seeded accounts use separate temporary passwords. No GitHub secrets or local environment files are needed. Test fixtures create their own random credentials and isolated databases.

The Compose health check initializes rs0 with mongo:27017 and waits for a writable primary. Container clients resolve mongo. Runner clients use loopback and directConnection=true so discovery does not require host DNS for mongo. A mongosh read in an aborted transaction confirms session support. The API image initializes indexes and seeds the Docker job with an exclusive 2025-04-01 Tunis boundary. Runner checks use the same interval. Timeout limits bound startup. Jobs always request teardown of their own isolated project, including volumes. Hosted VM disposal also isolates hard cancellations.

## Local reproduction

Use a clean clone with no .env, Docker Compose v2, Node 22.24.0, npm 11.21.3 and a Python 3.12 virtual environment. The following Bash commands assume an unused local port 27017 and a dedicated checkout. Keep your existing demo volume separate. Do not run volume removal against a development project.

```bash
set -euo pipefail
npm ci
python -m pip install openapi-spec-validator==0.9.0
npm run format:check
npm run lint
npm run typecheck
npm run validate:openapi
npm run build
npm run verify:build
npm audit --audit-level=low
npm audit --omit=dev --audit-level=low
npx --no-install playwright install --with-deps chromium

export COMPOSE_PROJECT_NAME="bymap-check-$(openssl rand -hex 8)"
trap 'docker compose down --volumes --remove-orphans' EXIT
export JWT_SIGNING_SECRET="$(openssl rand -hex 32)"
export SEED_ADMIN_PASSWORD="$(openssl rand -hex 32)"
export SEED_MODERATOR_PASSWORD="$(openssl rand -hex 32)"
docker compose up -d --wait --wait-timeout 150 mongo
npm run test:api
CI=true BROWSER_CHANNEL=chromium npm run test:web
SEED_ENABLED=true SEED_REFERENCE_DATE=2025-04-01 docker compose up --build -d --wait --wait-timeout 240
npm run ci:smoke
npm run db:validate -- --initial
```

## Troubleshooting and evidence

- Check Node and npm versions and the root lockfile first. Use actionlint on .github/workflows/ci.yml before changing triggers or expressions.
- For database startup failures inspect docker compose ps and db.hello().isWritablePrimary. Check for port or network collisions. The browser server reserves 4313, uses a single worker and disables rebuilds.
- For a browser failure download browser-results from the run within five days. It reports final counts, static test titles, file locations, duration, timeout, retry and outcome. Assertion diagnostics use fixed categories and matcher names with local test stack locations. Dynamic titles, raw error text and values are withheld. Reproduce the named spec locally with CI unset. A failure before reporter startup may produce no file. Raw traces, HTML reports, screenshots, snapshots and network logs can expose passwords, tokens and synthetic personal information. They are excluded. Docker failure diagnostics print service state, health and exit codes only.
- For future deployment, add a separate trusted-main stage after all six checks, with an approved environment and narrowly scoped credentials. Never expose deployment credentials to pull requests.

See the [GitHub workflow reference](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) and [Dependabot options](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference).
