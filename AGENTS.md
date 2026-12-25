# ByMap staff console · PRD-01

## Scope

Build a small, maintainable moderation console for a PFE selection test. Read any existing code first. Preserve unrelated work. The assignment in local-context/Test-PFE-ByMap-PRD-01-EN.pdf governs the deliverables. If the PDF is unavailable, use the acceptance checks below. The system design in docs/ByMap-System-Design.md is a proposal. Its growth sections are future options. Follow contracts/ByMap-OpenAPI.yaml for routes, names and responses. Keep deliberate contract changes synchronized with the UI, tests and docs.

Implement each milestone end to end. Start with a short plan, then write and run the code. Do not stop at scaffolding. Keep scope realistic for 1.5 to 2 working days. No access to ByMap systems, external sends, publication or repository pushes. Use only synthetic data. Keep local-context out of Git and Docker builds.

## Clean code

- Use Angular and TypeScript in apps/web, Node.js and Express with TypeScript in apps/api, and MongoDB. Use one compatible set of stable dependencies, one package manager and one lockfile. Prefer npm workspaces on a fresh project.
- Keep the API stateless and modular. Group code by feature. Parse and validate HTTP at the boundary. Put business decisions in focused services and persistence in focused query functions or repositories. Keep the transaction boundary inside the service. Avoid one abstract class or interface per file by habit.
- Use strict TypeScript. Narrow unknown values, use descriptive domain names, avoid explicit any, unsafe casts, non-null assertions and suppressed errors. Never weaken compiler, lint or test rules to make checks pass. Comments should explain trade-offs and invariants.
- Keep types aligned with OpenAPI. Do not expose database records wholesale. Use one error format, centralized error mapping and a request ID. Validate input on the server. Never pass the client's query object directly to MongoDB.
- Use small Angular standalone components, typed reactive forms, a typed HTTP client and feature-local state. Cancel stale requests. Keep policy decisions on the server. Avoid duplicate business logic in templates. Use reusable controls only where the same behavior occurs more than once.
- Prefer straightforward functions to speculative abstractions. Avoid generic CRUD frameworks, microservices, Redis, Kafka, Kubernetes and global state libraries for this test. No unused starter assets, empty modules, fake buttons, mock dashboard numbers or dead code.
- Run formatting, lint, type checks, tests and builds regularly. Provide root scripts for these checks. Review the diff for duplication and unnecessary dependencies before reporting completion.

## Product acceptance checks

1. Seed at least 3 cities, 10 zones, 50 residents, 200 posts and 60 reports covering 30 days, plus separate admin and moderator accounts. Use all four report categories. Include a reproducible case with five open reports on one published post and a separate post as a control. Include handled history. Re-running seed must preserve user decisions.
2. Validate JWT signature, algorithm, issuer, audience and expiry, and check the active staff account. Hash passwords with a maintained Argon2id library. Use local environment variables or generated local demo credentials. Commit only placeholders in .env.example. Never log passwords, tokens or request bodies. Enforce permissions in Express even when called without Angular.
3. Show the oldest open reports first. Support status, reason and city filters, stable cursor pagination by createdAt and ID, and detail with post, author, version and open report count.
4. Both roles may dismiss, remove and warn. Only an admin may suspend or read the audit log. Trim and validate a written reason. Every decision closes every open report for that post. Never change unrelated reports. Use a MongoDB replica set, including locally. Commit effects, closures, version increment and audit receipt in a single transaction. Check expectedVersion on the post and handle the actor-scoped Idempotency-Key as specified. Replay an identical successful request without repeating side effects. Reject stale or conflicting commands with 409.
5. Record actor, action, time, target, reason, before and after. Audit access and denials without credentials. Expose no update or delete operation for audit history. Keep all operational data on the server.
6. Count received reports by createdAt and handled reports by closedAt, per city and Africa/Tunis calendar day. Compute mean handling duration per closed report. Five reports closed by one decision count as five handled. Use null for a mean with no closures.
7. Follow docs/ByMap-UI.md. The normal decision flow takes at most three clicks. Review one row, choose an action with automatic focus on the reason, then submit. Display the impact before submission. Support keyboard use and mobile layouts.
8. After the required core passes, add GitHub Actions for lint, tests and build, plus an admin-only campaign simulator if the requested milestone includes extensions. Target one city or zone. Respect 22:00 to 08:00 quiet hours in Africa/Tunis and at most two planned notifications per user within any rolling 24 hours across campaigns. Generate a plan only. Unit-test time boundaries and overlapping reservations. Skip the control-group extension.

## Proof of completion

Use Jest or Vitest with Supertest and an isolated transaction-capable MongoDB. The core needs at least five automated API tests including permissions. Cover login, filtering and tied timestamps, forbidden suspension and audit reads, blank reason, all four action effects, multi-report closure, unrelated reports, repeated keys, a concurrent decision race, rollback on audit failure, and statistics across midnight. Use fixed time in time-sensitive tests.

Document the tested setup, demo account configuration, seed, schema, choices, assumptions, limits and references in README.md. Include an honest “Use of AI” paragraph describing the assistance actually used, including planning and code generation. Keep a simple Docker Compose startup path. Never claim a check passed unless you ran it.

At each milestone report a concise change summary, commands run and actual outcomes, any unresolved issues, and a short explanation the candidate can use in an interview. If tooling blocks one check, continue other safe work and report exactly what remains unverified.
