# ByMap engineering review · Step 13

Feature freeze. Reviewed the assignment, design, schema, UI and API references, source, tests, manifests and deployment files. The working folder had no Git metadata. File hashes provide a comparison against the local starting state only. No evidence about prior commits or remote history can be inferred.

## Assignment evidence

Paths under modules refer to apps/api/src/modules. API test names resolve under apps/api/test with .test.ts and browser specs under apps/web/tests with .spec.ts. V means **Implemented and verified** in this local review. Document checks use inspection and rehearsal where applicable.

|Result|Requirement|Implementation|Evidence|
|---|---|---|---|
|V|Angular, TypeScript, Express, MongoDB|Workspace manifests, Dockerfiles, compose.yml|Clean build, app and database tests|
|V|Synthetic minimums and geography|database/seed, geography/models.ts|seed, db:validate --initial, 5 cities, 20 zones, 100 residents, 500 posts, 150 reports|
|V|Spam, scam, hateful content, other across 30 days|domain.ts, database/seed|seed, statistics, initial validation|
|V|Schema and relationships|docs/database.md, docs/campaigns.md, README|Model and index inspection, database tests|
|V|City, status, reason, oldest first, cursor pages and details|moderation/queries.ts, cursor.ts|moderation/reads, moderation browser spec|
|V|Dismiss, remove, warn, suspend and required justification|moderation/validation.ts, policy.ts, effects.ts|moderation/decisions and moderation browser spec|
|V|One closure per open report on the selected post, closed history preserved|moderation/decisions.ts|moderation/decisions, statistics five-report replay|
|V|Three clicks plus typing|features/reports/queue.html and review form|moderation spec, Review → action → submit|
|V|JWT, moderator and administrator|auth/tokens.ts, middleware.ts, permissions.ts|auth API and browser suites|
|V|Administrator suspension and audit restrictions|moderation/policy.ts, audit/routes.ts|moderation/decisions, audit, insights|
|V|Read-only history, actor, before and after|audit/events.ts, mapper.ts, state.ts|audit and insights, no mutation route|
|V|Daily and city totals and weighted average|statistics/queries.ts, aggregation.ts, dates.ts|statistics and insights, Tunis bounds, correct creation/closure clocks and null empty averages|
|V|API and permissions tests|apps/api/test, isolated fixtures|Vitest and Supertest against replica set|
|V|Setup, examples, AI disclosure and synthetic-only seed|README, docs/seed-data.md, database/seed|Document inspection, clean startup and seed tests|
|V|Secret handling in reviewed files|config.ts, .env.example, .gitignore, .dockerignore|auth, browser session tests and artifact inspection|
|V|Optional city/zone targeting, active audience and stored simulation|campaigns/audience.ts, service.ts, models.ts|campaigns API and browser suites|
|V|Quiet hours and rolling cap including future reservations|campaigns/scheduling.ts|scheduling and campaigns, 08:00 allowed, 22:00 shifted, two per rolling day with exact 24h boundary|
|V|Simulation only, scheduling tests|campaigns/routes.ts, service.ts|Plan and concurrency tests, no delivery client|

CI and final submission packaging remain **Deferred to Step 14 or Step 15**.

## Findings and changes

|Severity|Problem|Correction and evidence|
|---|---|---|
|Critical / high|Development build, test workers, CSS parsing and archive toolchain exposed to advisories|Coordinated lockfile migration below. Both final npm audits returned zero.|
|Medium|Browser fixture changed the global clock, including token checks. A subsequent storage test received 401.|Shared API route setup now injects business time. The statistics test exercises redacted 503 and no-store. Real JWT expiry still tested.|
|Medium|Sensitive responses and nginx metadata warranted tighter defaults|No-store at API boundary, credential-bearing URL exclusion, nginx CSP and anti-framing, no access log, context and ignore exclusions. Critical CSS inlining disabled to avoid inline load handlers.|
|Medium|Preview reuse and sleeps made double-submit and stale-response tests timing dependent|Dedicated server on 4313 without HMR. Request gates and layout polling replace sleeps. Disconnected setup skips IPC send so fixture cleanup can run.|
|Medium|Account button's accessible name omitted visible identity across seven signed-in states|Included initials, username and role. Verified with the keyboard and axe regression.|
|Low|Offline campaign integrity scanned residents per recipient and recipients per plan|Set membership and grouping per campaign. Campaign and benchmark validation passed.|
|Low|Drift between fixtures and deployed API, undocumented probes|Shared route assembly, Tunis midnight helper, bounded decision HTTP request, session timer cleanup. Formal OpenAPI validation covers 11 paths including both probes.|

## Dependencies

Baseline lint and build passed. The supplied Step 12 suite had 246 API and 59 browser tests. Initial npm audit reproduced 4 critical, 5 high and 14 moderate package findings, production zero. A clean Angular 21 trial still had 5 high and 13 moderate. Angular 22 supports the patched build dependencies. No overrides, force fixes or advisory exclusions. See [Angular version compatibility](https://angular.dev/reference/versions) and [Vitest migration](https://vitest.dev/guide/migration.html).

- Angular common, compiler, compiler-cli, core, forms, platform-browser and router 20.3.36 → 22.3.4. Build and CLI 20.3.43 → 22.3.2. Vite 7.3.7 → 8.3.8.
- TypeScript 5.9.3 → 6.0.3, ESLint 10.4.0 → 10.17.0, Vitest 3.2.6 → 4.1.12. Added @axe-core/playwright 4.14.1. Playwright 1.66.1, Express 5.3.0, Mongoose 9.13.6 and driver 7.9.1 retained.
- Windows system Node 22.14.0 and npm 10.9.2 unchanged. Used portable Node 22.24.0 and npm 11.21.3. Use this pair for local commands. Docker uses the Node 22 bookworm image. npm flags transitive dts-resolver deprecation and lifecycle script review notices. npm audits do not cover image OS packages.

## Controlled measurements

Run npm run benchmark with a local replica set. Windows, Node 22.24, Docker MongoDB 8, synthetic 1,000 residents, 5,000 posts, 10,000 reports (9,910 open), 89 historical decisions. Deterministic relationships, dates and distribution, randomized fixture namespace, secrets and command keys. One warmup and 20 serial authenticated Supertest loopback requests per case, median of middle pair and nearest-rank p95, zero errors. Command includes full plan persistence for 204 active recipients. Guarded cleanup only affects the test namespace.

|Request|Median / p95 ms|Last bytes|Separate explain sample · docs / keys / ms|
|---|---:|---:|---|
|Queue|16.73 / 21.43|5064|status, createdAt, id · 26 / 26 / 2|
|City|17.15 / 19.51|5064|status, cityId, createdAt, id · 26 / 26 / 0|
|City + spam|20.08 / 22.13|4992|same · 101 / 101 / 1|
|Cursor|17.19 / 21.09|5064|queue index · 51 / 51 / 5|
|Detail|22.44 / 25.78|615|postId, status · 5 / 5 / 1|
|30 days|56.07 / 72.92|15911|createdAt, id · 10000 / 10000 / 41. Closures used queue index · 90 / 90 / 5|
|History|32.47 / 71.73|6408|descending at, id · 26 / 26 / 0|
|Simulation|75.10 / 124.65|268|cityId, status · 204 / 204 / 0. Partial userId, scheduledAt · 0 / 408 / 2|

Explain measures representative queries separately from API latency. Small samples, concurrent local tooling and a low closure fraction limit extrapolation. No production capacity claim. Revisit selective combined indexes with real distributions. Daily rollups would reduce the full arrival scan. Watch planner serialization, transaction time and history growth before widening the audience. No extra indexes or budget increases.

## Security and integrity

- Checked Argon2id hashing, hidden hashes, generic errors, HS256 only, issuer, audience, required claims, 900-second expiry, active staff and live role lookup. The auth suite exercises denials and rate limits. Browser tests check memory-only sessions, logout, redirects and expired requests.
- Protected routes authenticate and authorize server-side. Strict inputs, 8 kB auth and 100 kB general JSON limits, projected reads, explicit filters, signed cursors, template escaping, Helmet, configured CORS and nginx replacement of forwarded IPs were reviewed. Known local signing and seed values had zero literal matches in inspected source, builds, docs, public config and test output. This check cannot establish what appeared in prior versions.
- Duplicate commands use unique actor/key receipts. Both write paths use withTransaction, a 10-second deadline, scoped sessions and finally cleanup. Post versions and planner revision serialize competing changes. Tests cover lost responses, conflicts, concurrent winners, rollback on audit failure, bounded reservations and post-operation integrity. Append-only access still depends on database privileges. Local Compose is a development setup. Preserve loopback bindings and use TLS and separate restricted credentials before any deployment.
- Reviewed auth, geography, reports, decisions, stats, history, campaigns and probes against the contract, including cursor filters, roles, dates, request IDs, command keys and response mapping. openapi-spec-validator passed. No generated endpoint-by-endpoint conformance harness.

## Browser and build

Initial bundle rose from 382.83 to **401.53 kB** (+18.70, 4.9%) and estimated transfer from 85.59 to **87.48 kB** (+1.89, 2.2%) with the framework migration. CSS 6.73 kB raw, 2.01 estimated. Lazy routes remain separate (queue 27.52, campaigns 22.00, statistics 18.47, audit 15.94, login 9.38 kB). Locally bundled fonts, selected Lucide icons and SVG charts with table alternatives remain. Recheck shared imports if the initial bundle approaches the unchanged 500 kB warning.

Axe 4.14.1 WCAG 2.0/2.1 A and AA tags returned no violations on login, queue, decision, account, statistics, audit, campaign form and mobile navigation in Chrome, Playwright Firefox and WebKit. Native button text plus a screen-reader prefix replaced the overriding account label. Menu and review focus now use Angular afterNextRender. The representative test checks keyboard activation, Escape, restored focus, console errors and page width at 1920×1080, 1440×900, 1366×768, 1024×768, 768×1024, 390×844 and 320×740 on the three data pages. Browser regression coverage includes long and Arabic text, error and empty states, chart resizing and keyboard dialogs. These checks do not certify WCAG, prove pixel-level layout at all widths, or cover physical phones, assistive technology or Safari.

## Reproduction and limitations

A public-file-only copy excluded the development environment file, dependency folders, private reference material and build output. npm ci and a separate Compose project used generated credentials, alternate loopback ports and a separate subnet and volume. The replica set elected a writable primary. Index setup, initial seeding, nginx health and readiness, both logins, 25-row queue, detail, role-specific actions, daily/city reconciliation, audit inspection, campaign targeting preview and logout passed. The disposable stack and volume were removed. Business writes ran only against isolated fixtures.

Development counts remained 5 cities, 20 zones, 100 residents, 500 posts, 150 reports (60 open, 90 closed), 89 moderation decisions and zero reservations. Normal access events can grow. Both validation modes returned no violations. No Git actions or publication.

## Verification outcome

Passed npm ci, format, lint, strict typecheck, build, both npm audits, formal contract validation, both database validations and Docker rebuild. npm run test passed **307 tests** (247 API + 60 Chrome). The independent npm run test:web rerun also passed all 60 Chrome tests. The new tests cover statistics failure confidentiality and keyboard / responsive accessibility. Separate Firefox and WebKit runs covered the representative browser test only.

During development one isolated API setup timed out under installation load. A first full browser pass during edits had four failures (accessible label, account focus, moderator redirect and preview startup). After the control fixes and disabling rebuilds in the test server, the unchanged full suite passed. One ad hoc Docker campaign check failed before its exact assertion was isolated. Both subsequent runs passed, including an explicit wait for all zone options. No test retries or suppressions were configured.

Ready for Step 14 with the supported Node runtime, Chrome, a replica set and an isolated test port. Step 15 should refresh evaluator dates, recheck dependency advisories and inspect the actual Git staging area before submission.

<details>
<summary>Dependency evidence · 23 original findings</summary>

|Development package|Severity|Relationship|Before|Resolved tree|Advisory and affected range or dependency|
|---|---|---|---|---|---|
|@angular/build|critical|direct|20.3.43|22.3.2|beasties, semver, vite, vitest|
|@angular/cli|moderate|direct|20.3.43|22.3.2|pacote, semver|
|@sigstore/tuf|moderate|transitive|4.0.2|absent|tuf-js|
|@tufjs/models|moderate|transitive|4.1.0|absent|minimatch|
|@vitest/mocker|moderate|transitive|3.2.6|4.1.12|GHSA-82fw-gwwq-j7x9 (>=2.1.0 <4.1.11), GHSA-qxg6-89mg-rqv8 (>=2.1.0-beta.7 <4.1.12)|
|beasties|high|transitive|0.3.5|0.5.5|css-select, css-what, htmlparser2|
|css-select|high|transitive|6.0.0|7.0.0|css-what, domutils|
|css-what|moderate|transitive|7.0.0|8.1.0|GHSA-4x64-245j-54h4 (>=3.0.0 <8.1.0), GHSA-2xp8-p559-r942 (>=2.0.0 <8.1.0), GHSA-9j36-46c5-8qff (>=3.0.0 <8.1.0)|
|domutils|high|transitive|3.2.2|4.1.2|GHSA-42h4-gpjh-8xhf (>=1.3.0 <=4.0.2), GHSA-qx47-vpjg-465w (>=3.1.0 <=4.0.2), GHSA-f3vc-4w2g-4762 (>=1.1.0 <=4.0.2), GHSA-5pwf-qwq7-cwxj (>=1.0.0 <=4.0.2), GHSA-pvqx-4ghw-x6gp (>=1.5.0 <=4.0.2), GHSA-67qx-9g9r-35qr (>=2.8.0 <=4.0.2)|
|eslint|moderate|direct|10.4.0|10.17.0|minimatch|
|glob|moderate|transitive|13.0.7|absent|GHSA-qxr8-q827-836c (>=13.0.5 <=14.0.5), minimatch|
|htmlparser2|high|transitive|10.1.0|12.0.0|domutils|
|ignore-walk|moderate|transitive|8.0.0|absent|minimatch|
|minimatch|moderate|transitive|10.2.6, 11.0.22|11.0.22|GHSA-g3hv-75wg-m249 (>=7.0.0 <11.0.1), GHSA-c859-jr93-m5j4 (>=7.4.0 <=11.0.7)|
|npm-packlist|moderate|transitive|10.0.4|absent|ignore-walk|
|pacote|moderate|transitive|21.5.1|absent|npm-packlist, sigstore|
|semver|moderate|transitive|7.7.2, 6.3.2, 7.8.6|7.8.6|GHSA-rfgr-cjwv-66j6 (>=7.0.0 <7.8.6)|
|sigstore|moderate|transitive|4.1.1|absent|@sigstore/tuf|
|tar|high|transitive|7.5.24|absent|GHSA-25mm-r35j-6hgm (>=7.5.22 <8.0.0), GHSA-mhqm-9wj8-w7r4 (<8.0.0), GHSA-jmj2-9c5q-vw73 (>=7.5.5 <8.0.0), GHSA-hqgx-p3r3-2cfg (<8.0.0), GHSA-gvrf-jx37-rjv5 (<8.0.0), GHSA-6wwr-g865-f46r (>=7.5.22 <8.0.0), GHSA-4pf9-5fpx-xmr6 (>=7.5.5 <8.0.0), GHSA-3wwj-8j6r-q339 (>=7.5.5 <8.0.0), GHSA-98v3-7xjr-fg83 (>=7.5.22 <8.0.0), GHSA-wpwg-r92p-fjjh (<8.0.0), GHSA-rgjp-p5j7-w36x (>=7.5.0 <8.0.0), GHSA-qv2w-fc3h-pm27 (<8.0.0), GHSA-p96f-8xj2-g85p (>=7.0.0 <8.0.0), GHSA-mpg7-vg3p-wc3m (<8.0.0), GHSA-ffhw-4r4q-5cwv (<8.0.0), GHSA-7c32-79xj-j3jp (<8.0.2), GHSA-72fp-85cc-g945 (>=7.5.22 <8.0.0), GHSA-xm6h-2993-3ch9 (<8.0.0), GHSA-9hmx-4f52-v64x (<8.0.0), GHSA-5qxq-cgm8-6j7r (<8.0.0), GHSA-343g-5v7x-x325 (<8.0.0), GHSA-9239-v992-p74f (<8.0.0)|
|tinypool|critical|transitive|1.1.1|absent|GHSA-5gmw-xhrv-c9v3 (<=2.1.0), GHSA-85c8-ppgw-ccpr (<2.1.2)|
|tuf-js|moderate|transitive|4.1.0|absent|@tufjs/models|
|vite|critical|transitive|7.3.7|8.3.8|GHSA-p4f5-76q4-ffq7 (>=7.0.0 <7.3.8)|
|vitest|critical|direct|3.2.6|4.1.12|@vitest/mocker, GHSA-82fw-gwwq-j7x9 (>=2.1.0 <4.1.11), tinypool|

</details>

