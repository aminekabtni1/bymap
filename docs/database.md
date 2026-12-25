# ByMap persistence

Run `npm run db:indexes` against the configured development replica set. Docker runs the compiled initializer before Express. Explicit createCollection and createIndexes calls leave documents and unrelated indexes intact. Conflicting definitions or duplicate values fail startup and require a reviewed migration. Mongoose automatic index and collection creation is off.

## Documents

Domain IDs and references are BSON ObjectIds. The planner singleton and seed marker have string keys. Each collection has a unique _id index. Mutable documents carry createdAt and updatedAt. Store UTC instants as BSON dates, serialize with a Z suffix, and convert Africa/Tunis calendar boundaries to UTC for statistics. There is no __v field.

| Collection   | Fields and constraints                                                                                                                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| cities       | name and slug are required, trimmed and limited to 100 characters. Lowercase slugs contain Unicode letters or digits separated by single hyphens.                                                                                                |
| zones        | Same name and slug rules, plus required cityId. Reuse a slug across cities only.                                                                                                                                                                 |
| users        | Resident alias (1–100, multilingual), cityId, zoneId. Status defaults to active. Only suspended accounts carry suspendedAt. warningCount starts at zero. No credentials.                                                                         |
| staff        | Lowercase trimmed username (1–80), displayName (1–100), passwordHash, explicit admin or moderator role, active defaults to true. Hash is excluded from normal selection and document JSON. Never serialize explicitly selected lean credentials. |
| posts        | authorId, cityId, zoneId and trimmed text (1–5000). Status starts published with version zero. Only removed posts have removedAt. Retain original content.                                                                                       |
| reports      | postId, reporterId, immutable cityId at intake, reason (spam, scam, hateful_content or other). Status starts open with null closedAt and decisionId. Closed records require both and cannot predate intake.                                      |
| auditEvents  | at is the sole timestamp. actorId and role identify staff, except unknown failed login. kind, action, outcome (success, denied or failure), requestId, before and after describe the event. targetId identifies a post or campaign for commands. |
| campaigns    | createdBy, title, targetType, targetId, requestedAt, candidateAt, audience, scheduled, capped, simulationOnly and createdAt. Audience equals scheduled plus capped.                                                                              |
| planItems    | campaignId, userId, outcome, scheduledAt and createdAt. A capped recipient has no assigned time.                                                                                                                                                 |
| plannerState | String _id global and a revision counter shared across targets.                                                                                                                                                                                  |
| seedMetadata | String _id bymap-v1 and end, the exclusive seed boundary in epoch milliseconds.                                                                                                                                                                  |

Counters and versions are non-negative safe integers. String limits outside the API contract are local guardrails.

## Relationships

```mermaid
erDiagram
  cities ||--o{ zones : contains
  cities ||--o{ users : houses
  zones ||--o{ users : locates
  users ||--o{ posts : authors
  cities ||--o{ posts : locates
  zones ||--o{ posts : locates
  cities ||--o{ reports : snapshots
  users ||--o{ reports : submits
  posts ||--o{ reports : receives
  staff o|--o{ auditEvents : acts
  posts o|--o{ auditEvents : targeted
  users o|--o{ auditEvents : author
  reports o|--o{ auditEvents : source
  auditEvents o|--o{ reports : closes
  staff ||--o{ campaigns : creates
  cities o|--o{ campaigns : cityTarget
  zones o|--o{ campaigns : zoneTarget
  campaigns o|--o{ auditEvents : simulation
  campaigns ||--o{ planItems : contains
  users ||--o{ planItems : recipient
  plannerState {
    string id PK
    int revision
  }
  seedMetadata {
    string id PK
    long end
  }
```

Each campaign targets exactly one city or zone. The last two boxes are independent operational records. Their id denotes the MongoDB _id key.

Mongoose refs do not enforce foreign keys. Services and seed scripts must verify that each zone belongs to the selected city, authors exist, and both post and reporter exist at intake. Copy the post city then, regardless of reporter location. Validate the source report and author against the targeted post. Every closed report must point to its successful moderation event. Validate these relationships in the relevant session. Schema hooks perform no reads. Document validation runs on save. Query updates and bulk writes need explicit invariant checks and complete paired field changes.

## Secondary indexes

Keys ascend unless marked descending. The queue uses _id to break timestamp ties.

| Collection  | Ordered keys                                   | Purpose                                                           |
| ----------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| cities      | slug unique                                    | City lookup                                                       |
| zones       | cityId, slug unique                            | Local uniqueness                                                  |
| staff       | username unique                                | Operator lookup                                                   |
| users       | cityId, status                                 | Active city audience                                              |
| users       | zoneId, status                                 | Active zone audience                                              |
| reports     | status, createdAt, _id                         | Oldest first by status                                            |
| reports     | status, cityId, createdAt, _id                 | City queue                                                        |
| reports     | status, reason, createdAt, _id                 | Reason queue                                                      |
| reports     | createdAt, _id                                 | Unfiltered queue and received counts                              |
| reports     | postId, status                                 | Count and close related open reports                              |
| reports     | closedAt, cityId where closedAt is a date      | Handling statistics                                               |
| reports     | decisionId where decisionId is an ObjectId     | Reconstruct affected reports                                      |
| auditEvents | at descending, _id descending                  | Recent history                                                    |
| auditEvents | actorId, retryKey unique for string keys       | Actor-scoped replay without collisions for access records         |
| planItems   | campaignId, userId unique                      | One outcome per recipient and stable plan pagination              |
| planItems   | userId, scheduledAt where outcome is scheduled | Find earlier and later reservations without counting capped items |

Posts use the primary key for version-guarded writes. Avoid more filter permutations until query plans justify them.

## Transactions and audit

For each decision, compare _id and version to the expected version in a single conditional update. Increment version exactly once even on dismissal. A missed match signals a stale command. In one transaction apply effects, close every open report on that post with one timestamp and decisionId, and insert the matching event using the same session. Roll back on any failure.

Moderation records include sourceReportId, authorId, trimmed reason (1–500), action (dismiss, remove, warn or suspend), and typed snapshots of postStatus, authorStatus, warningCount, openReports and version. Campaign simulation snapshots use planState, audience, scheduled and capped. Access records use empty snapshots. Supply only approved action names and generated request IDs. Keep credentials, tokens and raw bodies out of all fields.

Successful commands store a lowercase UUID retryKey. Canonical identity combines kind, target, source report, action and trimmed reason with canonical.expectedVersion for moderation. Simulation stores title, target type, target ID and requested instant in canonical. Compare these values before returning the stored DecisionReceipt or PlanReceipt. Reject mismatched reuse. On a racing duplicate retry the lookup outside the aborted transaction. Private fields are excluded from regular reads. Map persistence records to explicit OpenAPI DTOs.

The audit module exposes inserts and reads, with separate index setup. Strong immutability requires database privileges allowing only find and insert on auditEvents for the runtime identity. Use a separate privileged initializer in production. The local unauthenticated replica set cannot enforce this separation.

## Campaign simulations

The [campaign reference](campaigns.md) describes the transaction and field definitions. campaigns references staff through createdBy and a city or zone through targetType and targetId. It stores the UTC request and adjusted slot, simulationOnly true and reconciled counts. planItems references campaigns and users. The unique campaignId/userId index orders each audience. The partial userId/scheduledAt index covers scheduled outcomes only. plannerState uses a global primary key to serialize slot decisions. Index initialization preserves the revision. Database validation checks plan counts, references, times, rolling limits and matching audit snapshots against persisted membership.

## Integrity and reproduction

MongoDB enforces unique indexes and transaction atomicity. Mongoose validates document shapes. The application checks permissions, linked records, the post version, planner revision and closure counts. Direct database access can bypass application rules.

Local Compose creates a single-member replica set named rs0. A standalone mongod cannot run the multi-document commands. Moderation and simulation use a snapshot, majority commit and a ten-second transaction deadline. The planner increments the global revision in the same transaction as the campaign, recipient items and audit receipt. Overlapping writers must retry against current reservations. A failed transaction leaves no committed revision increment.

The [generator](../apps/api/src/database/seed/generate.ts) distributes 150 reports across 30 completed Tunis days, using fixed scenarios, category quotas and deterministic identifiers. The history comprises 90 closed reports linked to 89 decisions. The initial seed and metadata marker commit together. A rerun validates the marked database and preserves subsequent writes. An unmarked nonempty dataset is rejected.

- Run `npm run db:validate -- --initial` immediately after first seeding for the expected initial distribution.
- Run `npm run db:validate` after decisions or simulations to check relationships, closures, snapshots, revisions, counts and reservations. Both commands fail on violations.
- With only Docker installed inside the project environment, use `docker compose exec -T api node apps/api/dist/scripts/seed.js --validate` and optionally append `--initial`.

See [seed scenarios](seed-data.md) and [demonstration steps](demo.md).
