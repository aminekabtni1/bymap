# Moderation API

All paths below are relative to /api/v1. Authenticate with a staff Bearer token. The server resolves account status and role from MongoDB on each request. The queue shows one row per report. A decision resolves every open report on its post.

## Reads

| Route                   | Required permission | Result                                                                          |
| ----------------------- | ------------------- | ------------------------------------------------------------------------------- |
| GET /geography          | reports.read        | Cities and zones ordered by name and ID. Each zone includes cityId.             |
| GET /reports            | reports.read        | ReportPage containing items and a nullable nextCursor                           |
| GET /reports/{reportId} | reports.read        | Report, post, author, openReportCount and allowedActions from a single snapshot |

For example, `GET /api/v1/reports?status=open&reason=scam&cityId=100000000000000000000002&limit=1` requests the oldest matching report. The following example illustrates the response shape with a synthetic timestamp and abbreviated cursor.

```json
{
  "items": [
    {
      "id": "600000000000000000000091",
      "postId": "500000000000000000000091",
      "cityId": "100000000000000000000002",
      "status": "open",
      "reason": "scam",
      "createdAt": "2026-12-12T08:00:00Z",
      "closedAt": null
    }
  ],
  "nextCursor": "<opaque continuation>"
}
```

Status defaults to open and also accepts closed or all. Reason accepts spam, scam, hateful_content or other. IDs are lowercase 24-character hexadecimal strings. Reject unknown parameters. Limit defaults to 25 and accepts 1–100. The projected query reads one extra document and returns no total count.

Continue with the same filters and the URL-encoded cursor. The cursor authenticates the last returned timestamp and ID, bound to the report route, ascending sort and normalized filters using a domain-specific HMAC key derived from the server signing secret. Changing page size is allowed. Key rotation invalidates old cursors. Cursor contents are not confidential. Query later timestamps or equal timestamps with a larger _id. This is a live queue. Refresh page one after a decision.

Open a report before submitting. The detail returns the original text even after removal. Closed reports and removed posts have no available actions. A suspended author prevents warning or suspension. The server checks permissions again when processing a command.

## Decisions

POST /reports/{reportId}/decisions requires Content-Type application/json and an Idempotency-Key UUID. Generate one fresh key per logical decision. Example body for a disposable test copy of scenario A:

```json
{ "action": "remove", "reason": "Misleading advance fee", "expectedVersion": 0 }
```

Illustrative 201 receipt:

```json
{
  "decisionId": "790000000000000000000001",
  "postId": "500000000000000000000091",
  "action": "remove",
  "closedCount": 5,
  "postVersion": 1,
  "closedAt": "2026-12-23T10:30:00.000Z"
}
```

| Action  | Permission                   | Effect                                            |
| ------- | ---------------------------- | ------------------------------------------------- |
| dismiss | reports.dismiss              | Leave post and author state unchanged             |
| remove  | reports.remove               | Soft-remove and retain content                    |
| warn    | reports.warn                 | Increment the active author's warning count once  |
| suspend | reports.suspend (admin only) | Suspend an active author and retain warning count |

Every action advances the selected post version once. No automatic suspension or unrelated closures occur. The command accepts only action, a trimmed reason of 1–500 characters and a non-negative integer expectedVersion. Actor, author, post and time come from trusted server state.

## Transaction and audit

The driver retries transient failures with a 10-second transaction deadline. All statements run sequentially on the primary using one session, snapshot reads and majority commit. The post is the serialization point even for dismissal. One timestamp covers the decision, closures and any removal or suspension. A single updateMany targets only open reports belonging to the post. Verify its modified count against the snapshot. Any failed step aborts the transaction.

```mermaid
sequenceDiagram
  participant Client
  participant API
  participant DB as MongoDB
  Client->>API: Submit version, action, reason and key
  API->>API: Authenticate, validate and authorize
  API->>DB: Begin snapshot and check actor + key
  API->>DB: Load report, post, author and open count
  API->>DB: Conditional version increment and action
  API->>DB: Close open group with event ID
  API->>DB: Insert audit snapshots and private receipt
  API->>DB: Commit with majority write concern
  DB-->>API: Committed
  API-->>Client: 201 receipt
```

The event records actor, role, action, target post, source report, author, reason, request ID, UTC time and outcome. Both snapshots contain post status and version, author status and warnings, and open count. Resolve membership by decisionId. Access events record successful geography and report reads using read_reports, and failed permissions using access_denied. Request bodies, bearer tokens and private replay fields are excluded from responses.

```mermaid
sequenceDiagram
  participant A as Moderator A
  participant DB as Shared post
  participant B as Moderator B
  A->>DB: Remove via first report, version 0
  B->>DB: Warn via second report, version 0
  DB-->>A: Commit version 1, close both
  DB-->>B: Write conflict, retry with fresh snapshot
  B->>DB: Recheck receipt and report
  DB-->>B: Report closed, HTTP 409
```

## Retry semantics

Compare kind, source report, action, trimmed reason and expectedVersion for the same actor and UUID before checking current report status. A different actor may reuse the UUID independently. On a unique-key race, read the winner outside the aborted transaction. The receipt is private until projected into the public response.

```mermaid
sequenceDiagram
  participant Client
  participant API
  participant DB as MongoDB
  Client->>API: Retry same command and key
  API->>DB: Find actor and key in audit history
  DB-->>API: Canonical command and receipt
  alt Exact normalized match
    API-->>Client: 200 original receipt
  else Different command or target
    API-->>Client: 409 IDEMPOTENCY_CONFLICT
  end
```

## Errors

All errors include code, message and requestId. HTTP 400 covers INVALID_REPORT_ID, INVALID_FILTER, INVALID_CURSOR and INVALID_DECISION. Authentication and permission failures return 401 and 403. REPORT_NOT_FOUND returns 404. For REPORT_ALREADY_CLOSED, POST_VERSION_CONFLICT, POST_ALREADY_REMOVED or AUTHOR_ALREADY_SUSPENDED, expect 409 and refresh the detail. On an idempotency conflict review the original intent before issuing a new key.

A per-instance limiter allows 240 moderation requests per staff ID per minute. Respect Retry-After on 429. On 503 or an uncertain network outcome, back off and retry the identical command with its original key. A multi-instance deployment needs shared counters for an aggregate limit. Correctness relies on MongoDB, independent of the counters.

## Query measurements

MongoDB executionStats on the local 150-report dataset, using the projected ascending queue and a limit of 26 including lookahead. The post lookup below measures matching open documents for scenario A.

| Filter              | Winning index keys             | Keys examined | Documents examined | Returned |
| ------------------- | ------------------------------ | ------------: | -----------------: | -------: |
| Open                | status, createdAt, _id         |            26 |                 26 |       26 |
| Open in Sousse      | status, cityId, createdAt, _id |            17 |                 17 |       17 |
| Open scam           | status, reason, createdAt, _id |            22 |                 22 |       22 |
| Open scam in Sousse | status, cityId, createdAt, _id |            17 |                 17 |        7 |
| Open on one post    | postId, status                 |             5 |                  5 |        5 |

No collection scans or blocking sorts appeared. The combined query filtered ten extra documents. Reassess that cost with representative traffic before adding an index. These small-sample observations do not establish production capacity. Future report ingestion should coordinate with the same post version to serialize arrivals against closure.

Run `npm run test` with the local replica set available. Integration tests seed separate random test databases. Keep the original demonstration database for read-only checks.

## Angular review workspace

Open /reports after signing in. The queue initially requests 25 open reports in server order. The three selectors update status, reason and cityId in the URL. Back and Forward restore filters, including across a sign-in redirect. Clear filters restores open reports in all cities for every reason. The page-size selector supports 10, 25, 50 and 100. The footer describes the current page position only. The API supplies no total.

Under apps/web/src/app/features/reports, Queue owns the filter and pagination signals. filters.ts validates URL parameters. ReportsApi caches geography within the workspace, lists reports, reads only the selected detail and posts commands through the existing bearer interceptor. Superseded list and detail requests are cancelled. Next pushes the opaque signed cursor onto a local stack. Previous pops it. First, refresh, filter edits, size changes and successful decisions restart the stack. An invalid cursor triggers a first-page read and a notice.

Review presents the original text as plain text with automatic direction. The post version, open count, author status and permitted actions come from the same detail response. The UI intersects allowedActions with staff permissions. Moderators may dismiss, remove or warn when available. Only administrators may also suspend. Closed reports are read-only. Express rechecks every command.

### Three clicks

1. Select Review on a report. Desktop keeps the queue beside the panel. Below 1200px a modal drawer isolates focus. Narrow screens use the full width.
2. Choose an available action. Focus moves to the required justification. Type 1–500 characters including at least one non-whitespace character. Enter inserts a newline.
3. Check the stated impact and use the final action button. The receipt supplies the actual closed count. The first page reloads under the active filters and focus returns to a remaining review control or the heading.

Tab through controls and activate buttons with Enter or Space. Escape closes the panel and restores row focus when there is no unresolved write. Closing a report discards its draft. Use the full report ID exposed on the reference when comparing similar records. Times are in Africa/Tunis.

### Failure recovery

Decision holds the form and the attempt in component-scoped memory. A logical command binds the report, normalized reason, action and observed post version to a crypto.randomUUID key. The UI blocks duplicate submits and does not automatically retry a mutation. During an uncertain outcome the payload stays locked. Retry original decision sends the same body and UUID. Success accepts 201 or a replayed 200. A changed intent after a definitive rejection gets a fresh key. Wait for Retry-After on rate limiting. The in-memory key is lost on reload or sign-out. If interrupted, inspect the current post and audit history before attempting another decision.

On 409 the UI distinguishes IDEMPOTENCY_CONFLICT from a concurrent change, displays the prior justification separately, reloads detail and queue, and requires a new action if still permitted. A protected 401 clears the session. Access denial and validation errors preserve the draft.

### Isolated interview demonstration

Start MongoDB and run `npm run test:web` with Playwright Chromium installed. The Playwright harness uses a disposable bymap_test database, temporary staff passwords and a separate loopback Express server. No decision needs to be sent to the persistent demonstration service.

To watch just the five-report case from the repository root, run `npm exec -w apps/web -- playwright test tests/moderation.spec.ts --grep "A: three clicks" --headed`. The test opens report ending 091, selects Remove post, types the reason and submits. Verify the receipt closes five, the open count goes from 60 to 55, the historical receipt stays intact and report 101 remains open. The fixture checks database integrity and one moderation event for this post. B keeps post 096, C drops the first warning response before replay, D verifies admin suspension, and F uses two contexts on reports 099 and 100. See [seed scenarios](seed-data.md) for the complete identifiers.

Set REVIEW_SHOTS=1 for local visual captures during the moderation suite. They are written under ignored local-context/screenshots/moderation. The staff identity is masked.
