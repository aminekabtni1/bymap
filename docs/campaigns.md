# Simulated campaigns

Only administrators can prepare a city or zone plan. **No real notifications are sent.** There are no delivery providers, workers, message bodies, control groups or edits. A scheduled result reserves a simulated slot. A capped result explains an omission.

## Workflow

Open /campaigns, enter a title of 1–120 characters after trimming, pick City or Zone, then choose the location and a future date and time in Africa/Tunis. Changing city clears the zone. The browser resolves the local time using Intl and checks for missing or ambiguous wall times. The preview has no side effects or estimated counts. Generate simulation commits the plan and opens /campaigns/:campaignId. Bookmark that address or follow View simulation from a Campaign event in Audit History. Expand a recipient reference for its full synthetic identifier. Create another simulation starts a fresh form.

```mermaid
flowchart TD
  A[Admin edits preview] --> B[Generate simulation]
  B --> C{Known actor and key?}
  C -->|Same command| D[Return original receipt]
  C -->|Different command| E[409 conflict]
  C -->|New| F[Check future time and increment planner revision]
  F --> G[Validate location and load active IDs]
  G --> H[Adjust quiet hours and read nearby slots]
  H --> I[Classify each resident]
  I --> J[Commit plan, items and audit receipt]
  J --> K[Inspect signed recipient pages]
```

## API

Use the staff bearer token. POST /api/v1/campaigns requires campaigns.create and an Idempotency-Key header containing a fresh UUID. Example using the original fixture, with a future timestamp chosen at submission:

```json
{
  "title": "Weekend offers in Mahdia",
  "targetType": "city",
  "targetId": "100000000000000000000004",
  "requestedAt": "2027-01-01T21:30:00Z"
}
```

A 201 PlanReceipt includes the normalized input, campaignId, candidateAt, audience, scheduled, capped and simulationOnly true. The example moves to 2027-01-02T07:00:00Z. Times have UTC Z suffixes and database millisecond precision. Audience counts come from the transaction. GET /api/v1/campaigns/{campaignId}?limit=10 requires campaigns.read. The result contains plan, items and nextCursor. Supply cursor on the next read. The signature binds the position to the plan. Items are ordered by increasing userId. The API defaults to 25 and accepts 1–100. The UI initially displays ten rows.

Invalid input, past time or incompatible page links return 400. Missing authentication returns 401 and insufficient permission returns 403. Unknown targets or plans return 404. Different commands sharing an actor and key return 409. Respect Retry-After on 429. A 503 or lost response may leave the outcome uncertain. Retry unchanged with the original UUID and payload. An identical committed command returns 200 even after the requested time. The form keeps uncertain commands in memory while mounted. Before recreating a request after reload, inspect Audit History.

## Audience and storage

Active user IDs come from one indexed query on cityId or zoneId plus status. Warnings do not remove eligibility. Suspended users and staff accounts are excluded. An empty location yields a valid zero plan. Later account changes do not rewrite membership.

- campaigns stores title, targetType, targetId, requestedAt, candidateAt, audience, scheduled, capped, simulationOnly, createdBy and createdAt. Counts reconcile to scheduled + capped = audience.
- planItems stores campaignId, userId, outcome, scheduledAt and createdAt. Unique (campaignId, userId) prevents duplicate membership and supports paging. The partial (userId, scheduledAt) index includes scheduled rows only. Capped rows have null time.
- plannerState holds the global revision under its primary key. npm run db:indexes initializes it on insert only. Existing user and audit indexes remain in use.

## Quiet hours

Temporal converts the instant to the Africa/Tunis calendar on the server. Constructing 08:00 on a local date accounts for month, leap-year and offset changes.

```mermaid
flowchart TD
  A[Requested UTC instant] --> B{Local hour in Tunis}
  B -->|Before 08| C[Today at 08 local]
  B -->|08 through 21| D[Preserve instant]
  B -->|22 or later| E[Next calendar day at 08 local]
  C --> F[UTC candidate]
  D --> F
  E --> F
```

## Rolling limit

Only scheduled slots strictly inside candidate ±24 elapsed hours can affect the result. One query retrieves these for all eligible IDs. Group by user, insert the adjusted candidate in time order and check consecutive triples containing it. A span under 24 hours means some half-open 24-hour window contains three reservations. Exactly 24 hours is allowed. Equal timestamps count individually. Looking forward protects plans created out of order. Midnight changes nothing. A capped user gets no replacement slot.

## Consistency and scaling

A ten-second MongoDB transaction uses snapshot reads, majority writes and sequential operations. The shared revision write precedes eligibility reads. On a transient write conflict the driver retries the transaction against a fresh snapshot. The campaign, bulk items, revision and one simulate event commit together. The event stores the admin, request, target, absent and planned snapshots, private normalized command and receipt. The actor/key index spans moderation and campaigns. Successful page reads log read_campaign access. Report statistics read reports only.

```mermaid
sequenceDiagram
  participant A as Planner A
  participant DB as Replica set
  participant B as Planner B
  A->>DB: Increment shared revision
  B->>DB: Increment same revision
  DB-->>B: Write conflict
  A->>DB: Reserve final slot and commit
  B->>DB: Retry from fresh snapshot
  DB-->>B: Include A reservation
  B->>DB: Commit capped item
```

The single revision serializes even unrelated cities. It suits the bounded demonstration. Large audiences would need background workers with resumable batches and transactional guards per user, deterministic lock ordering and idempotent items. No such infrastructure runs here.

## Rehearsal

Run npm run test:web with the local replica set running. The campaigns spec launches an isolated database with the clock at 1 April 2025 and a New York browser. For Tunis on 2 April generate A at 09:00, B at 14:00 and C at 18:00. A and B reserve two slots and C is capped. D at 23:30 moves to 08:00 on 3 April and remains capped. E at 09:00 on 3 April succeeds because A is exactly 24 hours old. Inspect five campaign events, the stored recipient pages and the unchanged report totals. Other tests exercise mixed city and zone eligibility, empty locations and lost responses. Keep the original demo database free of rehearsal reservations.
