# Audit history

## Reading the history

GET /api/v1/audit is the only audit resource. The authenticated account must be active and have audit.read (administrator). Express verifies the bearer token and looks up the staff account each time. Missing, expired or invalid credentials and disabled accounts receive 401. The permission middleware returns 403 for a moderator and appends one access_denied event. Client-supplied roles have no effect.

| Request                                                            | Purpose                             |
| ------------------------------------------------------------------ | ----------------------------------- |
| GET /api/v1/audit                                                  | Latest 25 events of any kind        |
| GET /api/v1/audit?kind=moderation&limit=10                         | Latest decisions                    |
| GET /api/v1/audit?kind=access                                      | Sign-ins, denied attempts and reads |
| GET /api/v1/audit?actorId=400000000000000000000001                 | One operator                        |
| GET /api/v1/audit?actorId=400000000000000000000002&kind=moderation | One operator's decisions            |
| GET /api/v1/audit?kind=campaign                                    | Existing campaign events if present |

Use each scalar once. Limit accepts 1–100. Unknown fields, invalid kind, malformed lowercase ObjectId, invalid limits and incompatible cursors produce 400. The per-instance limit is 240 audit reads per staff account per minute. Respect Retry-After on 429. A failed database read or required access write returns 503. The endpoint does not release a page when logging fails.

## Event projection

A single lean MongoDB query selects an allowlist of fields. The mapper constructs the response and projects nested fields by kind. MongoDB metadata, internal retry keys, canonical commands and saved receipts stay private. No staff lookup or population is performed per row. Authentication data and raw request bodies are excluded. The reason is public to administrators, so operators should never enter secrets in it.

Example of a final page containing a failed login with an unknown actor:

```json
{
  "items": [
    {
      "id": "710000000000000000000001",
      "at": "2026-12-23T10:30:00.000Z",
      "actorId": null,
      "kind": "access",
      "action": "login",
      "outcome": "failure",
      "requestId": "example-request",
      "before": {},
      "after": {}
    }
  ],
  "nextCursor": null
}
```

Moderation rows include role, targetId (post), sourceReportId, authorId and reason. Before and after contain postStatus, authorStatus, warningCount, openReports and version. One decision can close many reports. Its event ID is their decisionId. Access rows have empty snapshots. Geography and report reads use read_reports, with a target for detail reads. Successful audit reads use read_audit. Existing campaign records project planState, audience, scheduled and capped. There is no campaign execution in this feature.

## Pagination and read logging

The query orders by at descending then _id descending. It fetches one extra row to decide whether a continuation exists. Continue with the same kind and actorId and the URL-encoded nextCursor. A different page size is allowed. The cursor authenticates the last returned timestamp and ID, route, sort and normalized filters. The report queue retains its own signing scope and ascending order. Signing-key rotation invalidates outstanding cursors.

The next request selects earlier timestamps or a smaller ID at the same timestamp. The API selects and maps the page first, writes one access record with the server request ID, then returns the page with Cache-Control no-store. The insert does not invoke the read endpoint. Newer events stay above the continuation boundary. Refresh the first page to see them. This is a live view, so backdated inserts can appear on later pages. Moderation statistics and seed checks count successful moderation events separately from access records.

```mermaid
sequenceDiagram
    participant M as Moderator
    participant API as Express
    participant DB as MongoDB
    participant A as Administrator
    M->>API: Remove a post with a key and version
    API->>DB: Transaction updates post, closes reports and inserts event
    DB-->>API: Majority commit
    API-->>M: 201 decision receipt
    M->>API: GET /audit
    API->>DB: Append one access_denied
    API-->>M: 403
    A->>API: GET /audit?kind=moderation
    API->>DB: Select projected page newest first
    DB-->>API: Committed moderation rows
    API->>DB: Append read_audit with admin and request ID
    API-->>A: 200 items and nextCursor
    M->>API: Repeat identical decision
    API->>DB: Read original receipt
    API-->>M: 200 without another decision
```

## Measured query plans

Local replica set with 121 audit records before smoke testing. All six executionStats runs used at descending and _id descending. No blocking sort or collection scan appeared. The default page requests 26 documents including lookahead.

| Query                | Keys examined | Documents examined | Returned |
| -------------------- | ------------: | -----------------: | -------: |
| Default              |            26 |                 26 |       26 |
| Moderation           |            58 |                 58 |       26 |
| Access               |            26 |                 26 |       26 |
| Admin actor          |            50 |                 50 |       26 |
| Admin and moderation |            98 |                 98 |       26 |
| After first 25       |            26 |                 26 |       26 |

The combined filter did the most extra work. A kind or actorId prefix before the two descending keys can reduce scans for selective queries. At this size there is no workload evidence for the added index cost on every access write. Revisit with production query frequency, examined-to-returned ratios and latency. No new index was added.

## Append-only boundary and retention

The application exposes inserts and reads only. There is no audit mutation route. Transactions bind successful moderation effects to their audit insert. The development MongoDB deployment does not enforce database-level immutability. In production give the API only find and insert privileges on auditEvents and separate schema-management privileges from runtime access. Restrict privileged maintenance and monitor its use.

Define retention, legal holds and replay windows before moving old records. Archive time partitions to access-controlled, retention-locked storage, reconcile counts, test restoration and keep actor and decision references resolvable. Keep active idempotency receipts available for the full retry window. Plan separate access-history retention as reads grow. Archival and export are outside this release.

## Dependency review at Step 6

For the current toolchain and resolution of development findings see [Step 13](quality-review.md).

Before migration the production audit counted two critical package findings from one dependency chain. The direct API dependency mongoose 8.24.15 required mongodb ~6.20.0 and installed 6.20.0. The driver advisories were [GHSA-qmhq-mh7j-xr7c](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c), [GHSA-77w5-j825-v4qm](https://github.com/advisories/GHSA-77w5-j825-v4qm) and [GHSA-c5cf-gf4q-92vj](https://github.com/advisories/GHSA-c5cf-gf4q-92vj). Mongoose inherited the finding. The installation uses a replica-set URI without SRV or OIDC. The code does use transaction timeouts.

The first stable driver line beyond the combined affected range is 7.9. Mongoose 9.12.0 still selected 7.8.0. The API now pins mongoose 9.13.6 with its supported ~7.9 driver, locked to 7.9.1. See the [Mongoose 9 migration guide](https://mongoosejs.com/docs/migrating_to_9.html). Node 22.14.0 satisfies the runtime requirement. The existing Node 22 images and TypeScript 5.9.3 remain in place. Validation hooks already use synchronous functions, ObjectIds use hexadecimal strings and updates use operators. UUID keys remain strings. The negative enum tests set invalid values on documents before saving to exercise runtime validators under stricter create types. No schema, index or data migration is required.

The full npm audit fell from 25 findings to 23. The production-only audit fell from two to zero. The remaining 4 critical, 5 high and 14 moderate findings concern development tooling. Angular build 20.3.43 pins Vite 7.3.7 and expects Vitest ^3.1.1. Vitest 3.2.6 requires tinypool ^1.1.1. The affected ranges extend past these supported lines. npm suggests major changes to Angular build and Vitest plus a CLI downgrade. Other tooling findings include ESLint, CSS parsing, archive and package tooling. Review those separately with compatible Angular, Node and test tooling. No overrides, force fixes or advisory exclusions were used.

## Angular inspection

The /audit guard and navigation require audit.read. The lazy audit page requests newest events with a default limit of 25. Type, actor and page size live in the URL. Open a record and choose Filter by this actor for an exact identifier match. Changing filters starts a fresh cursor chain. Next saves the signed cursor in memory, Previous retraces it and First or Refresh reads the newest page. If a cursor expires, retry from the beginning.

Every page read logs access on the server. There is no polling. Opening the read-only drawer uses the selected event directly. Technical information expands to show request and event identifiers. The comparison displays supplied fields only, retaining zero values and marking changes with arrows. Escape closes the dialog and returns focus. Unknown login actors have no actor filter.
