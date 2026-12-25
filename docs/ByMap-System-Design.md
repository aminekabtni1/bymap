# ByMap moderation console

**PRD-01  /  PFE 2027  /  Proposed system design**

Build one stateless Express API with separate modules for staff access, moderation, audit, statistics and campaign simulation. Angular provides the staff interface. MongoDB stores the shared state so a second API instance can safely serve the next request.

```mermaid
flowchart TD
  Staff["Admin or moderator"] --> Web["Angular console"]
  Web -->|"JSON and staff JWT"| API["Express API"]
  API --> Auth["Staff access"]
  API --> Mod["Moderation"]
  API --> Stats["Statistics"]
  API --> Plan["Simulation"]
  Mod -->|"One transaction"| DB[("MongoDB replica set")]
  Auth --> DB
  Stats --> DB
  Plan --> DB
  Seed["Local seed script"] --> DB
```

> **The rule that drives the design**  
> Five reports about one post require one decision. The system changes the post or author, closes all five reports and records one moderation event together. A failed write leaves the original state intact.

### Scope and trade-offs

| For the selection test | When demand grows |
| --- | --- |
| One Angular build, one Node.js process and a local MongoDB replica set. Keep the services together in Docker Compose. | Put identical API instances behind a load balancer. Add resilient database nodes, background jobs or summaries when measurements justify them. |
| Simulate campaigns and run GitHub Actions as the two selected extensions. Use synthetic data throughout. | Keep moderation synchronous. Move slow plan generation and reporting work away from the queue if they affect response times. |

### Reading guide

**02–05** Staff workflow, code structure, collections and HTTP contract.  
**06–10** Concurrent decisions, indexes, permissions, statistics and campaigns.  
**11–16** Growth, capacity tests, delivery checks and references.

---

## 02 · The three-click decision

A moderator should see the evidence, the consequence of the action and the number of affected reports together. Keep the list and detail on one page with a panel that opens beside the selected row.

| Report | City | Reason | Status | Submitted |
| --- | --- | --- | --- | --- |
| R17 | Tunis | Scam | Open | 09:00 |
| R18 | Tunis | Scam | Open | 09:10 |
| R19 | Sousse | Spam | Open | 09:20 |

**Example detail.** Post P42 has five open reports. The moderator selects Remove and explains that the offer links to a fake payment page. The submit button reads “Remove and close 5 reports”.

### From the queue to a recorded outcome

1. **Open a row.** Load its post, author, version and number of open reports. Show the category and the post text as evidence. The oldest open report appears first.
2. **Choose one action.** Show the impact next to the choice. Move focus into the mandatory reason field automatically. Typing needs no extra click.
3. **Submit once.** Keep the reason visible while saving. On success, remove every affected row from the open queue, refresh counts and focus the next report.

### What happens when something goes wrong?

| Event | Angular behavior |
| --- | --- |
| Two people act at once | On 409, retain the draft, fetch fresh details and show the changed state. Require a new explicit choice before submitting again. |
| Response lost | Keep the same request body and retry key. Disable duplicate submits while the original request is pending. |
| No matches or load failure | Offer “Clear filters” for an empty list and “Retry” for an error. Keep the active filters in the URL. |
| Keyboard or small screen | Use visible focus, text labels for states and an announced result. On narrow screens show a full-width detail panel and restore focus on close. |

---

## 03 · How to organize the code

A modular monolith has one deployable backend with clear responsibilities inside it. Each feature has a small public interface. A controller parses HTTP, a service enforces the rules and a repository handles MongoDB queries.

### Repository map

| Location | Responsibility |
| --- | --- |
| `apps/web/src/app/` | Angular routes, feature components, forms and REST clients. Keep API types aligned with the OpenAPI contract. |
| `apps/api/src/modules/` | TypeScript modules for auth, geography, moderation, audit, stats and campaigns. Keep transport code separate from domain rules. |
| `apps/api/src/platform/` | Mongo client and session factory, configuration, clock, request IDs, validation, error mapping and logging. |
| `apps/api/scripts/` | Replica readiness checks, index creation and repeatable synthetic seed. Restrict database resets to named test databases. |
| `contracts/` and `tests/` | API contract, fixed fixtures, integration tests and a concurrency suite against a real replica set. |
| `compose.yaml` and `.github/workflows/` | Local startup and automated checks. Store environment variable names in `.env.example`. |

### Angular routes and ownership

| Route | Components and behavior |
| --- | --- |
| `/login` | A reactive login form and in-memory staff session. Attach the token only to same-origin API calls. |
| `/reports` | Queue, filters, detail panel and decision form. Cancel obsolete filter requests. Discard stale responses when the selected row changes. |
| `/stats` | Date and city selectors, daily counts, city breakdown and an accessible data table. Show the selected time zone. |
| `/audit` | Admin view with actor and event filters. Show the changed fields side by side and expose no editing controls. |
| `/campaigns` | Admin form and simulated plan. Display target, local time, eligible count, capped count and a paginated recipient list. |

> **Keep one owner for every write**  
> The moderation service starts the transaction and passes its session to the repositories and audit writer. The stats module only reads. Both Angular and Express use the same action names, but Express makes the authorization decision.

---

## 04 · MongoDB data model

Use ObjectIds for references and BSON dates for UTC instants. Keep staff accounts separate from the residents whose posts are moderated. Each report stays individually addressable even after a bulk closure.

```mermaid
flowchart TD
  C["cities"] -->|"contains"| Z["zones"]
  Z -->|"home zone"| U["users"]
  Z -->|"post location"| P["posts"]
  U -->|"author"| P
  P -->|"one to many"| R["reports"]
  U -->|"reporter"| R
  S["staff"] -->|"actor"| A["auditEvents"]
  R -->|"decisionId"| A
```

### Collection fields and invariants

| Collection | Important fields and rules |
| --- | --- |
| `cities`, `zones` | Both have `name`. Each zone has one `cityId`. Use unique city names and unique zone names within a city for this dataset. |
| `users` | `alias, zoneId, cityId, status, warningCount`. Check city against zone. Users start active with zero warnings. |
| `staff` | `username, passwordHash, role, active`. Normalize usernames and enforce uniqueness. Valid roles are admin and moderator. |
| `posts` | `authorId, text, zoneId, cityId, status, version`. State is published or removed. Keep removed content for authorized review. |
| `reports` | `postId, reporterId, cityId, reason, status, createdAt, closedAt, decisionId`. Snapshot the post city at intake. Both closure fields are null while open. |
| `auditEvents` | `actorId, role, kind, action, at, targetId, before, after, requestId, outcome`. Include source report, author and reason for moderation. Store the retry key, canonical input and receipt privately. |
| `campaigns`, `planItems` | One campaign stores the target, times and totals. Each plan item stores `campaignId, userId, outcome, scheduledAt`. See page 10. |

> **One stable link**  
> Use the moderation event’s ID as the decision ID. Retrieve its affected reports by `decisionId` instead of growing an array of IDs in the post or audit event.

---

## 05 · REST API contract

Serve all routes under `/api/v1` on the Angular origin. Use JSON and a bearer JWT after sign-in. The companion `ByMap-OpenAPI.yaml` defines payloads, validation constraints, role requirements and response codes for all nine operations.

| Method and path | Access | Result |
| --- | --- | --- |
| `POST /auth/login` | Public | Short-lived token, staff ID and role. |
| `GET /geography` | Both | Cities and their zones for selectors. |
| `GET /reports` | Both | Oldest first. Supports status, reason, cityId, cursor and limit. |
| `GET /reports/{reportId}` | Both | Report, post, author, open count and allowed actions. |
| `POST /reports/{reportId}/decisions` | Both¹ | Apply one decision to the post. Return the closed count and new version. |
| `GET /audit` | Admin | Newest events first. Filter by kind or actorId. |
| `GET /stats` | Both | Local days and cities in the requested range, plus totals. |
| `POST /campaigns` | Admin | Create a simulated send plan. |
| `GET /campaigns/{campaignId}` | Admin | Plan totals and a page of recipients. |

¹ Only admins may suspend. Both roles may dismiss, remove or warn.

### Example request and result

```http
POST /api/v1/reports/000000000000000000000017/decisions
Authorization: Bearer <staff-jwt>
Idempotency-Key: 66436c68-0b28-4ef2-b78c-ea6c3ff245bb
Content-Type: application/json

{ "action": "remove", "expectedVersion": 7,
  "reason": "The offer links to a fake payment page." }
```

**201 Created.** The result contains `decisionId`, `postId`, `action`, `closedCount` of 5, `postVersion` of 8 and `closedAt`. Repeating the same command and key returns the original receipt with 200.

**Errors.** Return `{code, message, requestId}`. Use 400 for malformed input, 401 for missing or invalid credentials, 403 for forbidden operations, 404 for missing resources and 409 for conflicts. On 429 or 503, back off and preserve the key when retrying.

---

## 06 · Two moderators, one decision

Suppose two staff members open different reports on post P42. Both see version 7. Checking only the selected report would let them race. Make the post the shared document that every decision must update. [1–3]

```mermaid
sequenceDiagram
  participant A as Moderator A
  participant DB as API and MongoDB
  participant B as Moderator B
  A->>DB: Remove P42 at version 7
  B->>DB: Warn on P42 at version 7
  DB->>DB: Commit version 8 and close five reports
  DB-->>A: 201 with receipt
  DB-->>B: 409 after rechecking state
```

### The transaction, in order

1. **Authorize and normalize.** Verify the staff account, action and trimmed reason of 1–500 characters. Build a canonical request from route, target and normalized body. Generate a stable event ID for the command.
2. **Look for a replay first.** In the transaction, look up the actor and retry key. Return the stored receipt for an exact match. Reject a reused key with different input. Otherwise read the open report, post and author.
3. **Claim the post.** Match its ID, published state and expected version in a conditional update. Increment the version for every action, including dismiss. Apply removal here if requested. A failed match is a 409.
4. **Apply the effect.** Warn increments the author’s warning count once. Suspend changes an active account to suspended. Reject an incompatible author state. Dismiss changes no content. Close all open reports on the post with one timestamp and the event ID.
5. **Record and commit.** Check that at least one report changed. Append the before/after event and receipt in the same session. Use snapshot reads and majority writes. Run operations sequentially and return success only after commit.

> **Recovery**  
> Use the driver’s transaction retry handling with a deadline. Recheck state on retry. On duplicate key, read the committed receipt outside the aborted transaction and compare input. On an uncertain outcome, retry with the same key. An audit failure rolls back every change.

---

## 07 · Query design and indexes

The queue is the main read path. Start with indexes for the default open queue, report closure and the two statistics date fields. Add filter combinations only when query plans and actual use justify their write cost. [4–5]

### Index plan

| Collection | Keys in index order | Query served |
| --- | --- | --- |
| `reports` | `status, createdAt, _id` | Open or closed queue, oldest first. |
| `reports` | `createdAt, _id` and separately `closedAt, cityId` | All statuses and date-range analytics. |
| `reports` | `postId, status` and separately `decisionId` | Find all open reports on a post or reconstruct a decision. |
| `reports` | `status, cityId, createdAt, _id` | Add for frequent city filters. Consider a reason variant only after measuring. |
| `auditEvents` | `at DESC, _id DESC` | Recent history with stable ties. |
| `auditEvents` | Unique `actorId, retryKey` only where `retryKey` is a string | Deduplicate commands without blocking ordinary access events. |
| `planItems` | Unique `campaignId, userId` plus `userId, scheduledAt` | One result per user per plan and time-window checks. |

### Stable pagination without large offsets

```text
filter  = status + optional reason + optional cityId
after   = createdAt > t OR (createdAt = t AND _id > lastId)
query   = filter AND after
order   = createdAt ASC, _id ASC
fetch   = limit + 1
```

Return 25 rows by default and at most 100. If an extra row exists, build an opaque cursor from the last returned pair, route and normalized filters. Validate the cursor and reset it when filters change. Use descending comparisons for audit history. The queue is a live view, so refresh page one to see new or changed items.

> **Avoid one query per row**  
> Render list rows from the report’s own fields. Fetch post and author only for the open detail panel. Use a consistent snapshot for detail so its version matches the displayed count. Inspect `explain("executionStats")` on realistic data, including selective filters.

---

## 08 · Permissions and audit history

Treat every browser request as untrusted. The UI hides unavailable controls. Express verifies the identity and current role on every protected request and checks the action again before changing state. [7–9]

| Capability | Moderator | Admin | Effect |
| --- | --- | --- | --- |
| Inspect reports and statistics | Yes | Yes | Read-only access to operational data. |
| Dismiss | Yes | Yes | Keep the post and author unchanged. |
| Remove | Yes | Yes | Set the post to removed. |
| Warn | Yes | Yes | Increment the author’s warning count. |
| Suspend | No | Yes | Suspend the author. Other posts stay as they were. |
| Read audit history | No | Yes | View event records and state changes. |
| Plan a campaign | No | Yes | Reserve simulated slots only. |
| Edit or delete audit history | No | No | No API operation exists. |

### Staff session and request controls

- **Sign-in.** Verify a salted Argon2id hash with a maintained library. Rate-limit login attempts by account and source, with a shared limiter when replicated. Respond with the same failure message for invalid logins.
- **JWT.** Issue a 15-minute token. Pin the allowed algorithm and validate the signature, issuer, audience, subject and expiry. Check the active staff record. Keep the token in Angular memory and clear it on logout or expiry. A refresh requires sign-in again.
- **Input.** Accept only known fields, enums, scalar IDs and bounded lengths. Construct MongoDB queries from validated values. Render reported text as plain text. Use HTTPS in deployment, a same-origin proxy, a restrictive content policy and no public MongoDB port.

### What the audit event proves

Each successful decision records the actor, role, target post, source report, author, action, written reason, timestamp and request ID. Capture post state and version, author status, warning count and open report count before and after. Plan events record target and totals.

Log reads, sign-ins and rejected attempts as access events with outcome and empty state snapshots. Log an audit read after selecting its page. Redact tokens, passwords and bodies. Give the application insert and find privileges on the audit collection, with no update or delete rights. A database administrator remains a separate trust boundary.

---

## 09 · Statistics that reconcile

Measure reports, even when one action closes several. Attribute each report to the city of the post when it was reported. Group dates in `Africa/Tunis` and store the underlying instants in UTC. [6]

### Two separate time windows

| Metric | Calculation per local day and city |
| --- | --- |
| Received | Count reports whose `createdAt` falls in the day. Include reports later closed. |
| Handled | Count closed reports whose `closedAt` falls in the day, including those received earlier. |
| Average handling time | Sum `closedAt − createdAt` in milliseconds for the handled reports and divide by their count. Return null if none closed. |
| Overall average | Divide the total duration by total handled across all buckets. A simple average of city means would distort the result. |

### Worked example · Tunis

Two reports arrive yesterday at 23:00 and 23:30. Three more arrive today at 08:00, 08:30 and 09:00. At 10:00 today, one decision closes all five reports about the same post.

| Local day | Received | Handled | Average handling time |
| --- | --- | --- | --- |
| Yesterday | 2 | 0 | — |
| Today | 3 | 5 | 5 h 12 min |
| Total | 5 | 5 | 5 h 12 min |

**Check the arithmetic.** The durations are 11, 10.5, 2, 1.5 and 1 hour. Their sum is 26 hours. Dividing by five gives 5.2 hours, or 18,720,000 ms. The audit log contains one moderation event.

### Query strategy

Accept an inclusive `from` day and exclusive `to` day, at most 90 days apart. Convert each local midnight to a UTC boundary. Run one indexed match for arrivals and a second for closures, using the same snapshot. Group each by city and `$dateTrunc` with the Tunis time zone, merge the results and fill missing count cells with zeros.

> **When reporting gets expensive**  
> Store received count, handled count and summed duration per city and day. Recompute affected buckets from source records, publish a freshness timestamp and reconcile against raw totals. Replacing a bucket makes a repeated rebuild safe.

---

## 10 · Simulated notification plans

An admin selects one city or zone and a future time. The console returns a plan for active residents. It never contacts a delivery provider. Each planned notification counts toward the simulated limit across campaigns.

### Plan one campaign

1. **Select the audience.** Validate the target and requested instant. Select distinct active users in that city or zone. Store the target, time and title with the plan. A valid empty audience produces a zero-count plan.
2. **Apply quiet hours first.** Evaluate in `Africa/Tunis`. At or after 22:00, move to 08:00 the next local day. Before 08:00, move to 08:00 that day. Exactly 08:00 is permitted. Convert the candidate time back to UTC.
3. **Check the rolling limit.** For each user load existing scheduled slots less than 24 hours either side of the candidate. Insert the candidate into this sorted list temporarily. Reject it if any three consecutive slots containing it span less than 24 hours. This protects existing bookings after the candidate time.
4. **Save the result.** Record scheduled or capped per user, with a null time when capped. Return audience, scheduled and capped counts. Verify that the last two sum to the audience. Capped users are skipped for this campaign.

### Boundary and overlap cases

| Candidate in Tunis | Existing slots for one user | Expected outcome |
| --- | --- | --- |
| 07:59 or 08:00 | None | Both yield 08:00 that day. |
| 21:59 or 22:00 | None | Keep 21:59. Move 22:00 to 08:00 tomorrow. |
| Today 12:00 | Today 08:00 and 10:00 | Capped. Three would fit inside 24 hours. |
| Today 08:00 | Yesterday 08:00 and 12:00 | Allowed. The first is exactly 24 hours old. |
| Today 10:00 | Today 12:00 and 16:00 | Capped. Two slots are already booked later. |

> **Enforce the cap when two plans run together**  
> For the small seed, increment one shared `plannerState` revision inside the plan transaction before checking slots. Conflicting planners retry with fresh data. Commit items, totals and audit receipt together. Reuse the decision retry-key policy. Page 11 replaces this single lock at scale.

---

## 11 · Scaling in stages

The first deployment can run on one machine. Add capacity at the component that is actually limiting throughput. The topology below is a growth option. The selection test needs none of the background infrastructure.

```mermaid
flowchart TD
  Web["Angular staff client"] --> Edge["TLS and load balancer"]
  Edge --> A["Express instance A"]
  Edge --> B["Express instance B"]
  A --> DB[("MongoDB replica set")]
  B --> DB
  DB -->|"Durable jobs"| W["Bounded background workers"]
  W -->|"Plans and daily summaries"| DB
```

### What to change and when

| Signal | Change | Guardrail |
| --- | --- | --- |
| API CPU or event-loop delay grows while MongoDB is healthy | Run additional identical API containers. Share verification keys and rate limits. | Budget total database connections across every instance. Keep sessions out of process memory. |
| Large report scans or slow dashboards | Inspect query plans and indexes first. Compute city/day summaries in background jobs if needed. | Keep moderation reads on the primary. Show summary age and reconcile late changes. |
| Plan creation blocks the queue | Add an asynchronous endpoint returning 202 and a job ID. Write a durable job with the campaign in one transaction. | Use leases with expiry, bounded retries and a failed-job queue. Make work safe to repeat. |
| A single post attracts extreme volume | Track closure size and transaction time. If too large, introduce a case for each group of reports on a post. | Switch all read paths to the case’s closed state atomically before backfilling report fields in batches. |

**Parallel plans.** Freeze the audience per job. Workers update a per-user guard document inside each slot transaction and enforce uniqueness on campaign and user. Retry conflicts, resume expired leases, derive totals from items and append a completion event. Publish the plan as complete only when every recipient has an outcome.

---

## 12 · Capacity and failure recovery

These are proposed experiments and acceptance targets. ByMap gave no production traffic levels, uptime requirements or benchmarks. Measure the baseline before promising capacity.

### A workload you can reproduce

| Assumption | Calculation | Consequence |
| --- | --- | --- |
| 100 staff refresh every 5 seconds | 100 ÷ 5 = 20 queue reads/s | Test first and later pages with 25 rows and a mix of filters. |
| Each opens one detail every 10 seconds and decides once per minute | 10 detail reads/s and about 1.7 decisions/s | Approximately 32 requests/s before analytics, campaign traffic and retries. |
| Threefold burst | About 95 requests/s | Test a short burst near 100 requests/s. Include repeat clicks and shared posts. |
| 10,000 reports/day for a year | 3.65 million reports | At an illustrative 1 KB per report, about 3.65 GB of raw reports. Budget separately for indexes, replication, access logs and backups. |

### How to judge the result

Seed a separate performance database with realistic timestamps and skewed post popularity. Warm up for two minutes, hold the baseline for ten, then burst for two. Repeat with a campaign and statistics query running. Compare one API instance with two under the same database limits.

- **Proposed targets.** At baseline, 95% of list requests finish within 250 ms and decisions within 500 ms. Track unexpected 5xx below 0.5%. Count expected 409 conflicts separately. Verify zero duplicate decisions, partial closures and missing audit events.
- **Observe.** Record request ID, route, latency, outcome, pool wait, event-loop delay, documents examined, retry counts, oldest open report age, audit write rate and job lag. Avoid user identifiers as metric labels.

### Recovery playbook

| Failure | Response and proof |
| --- | --- |
| Database or audit write unavailable | Fail the affected write with 503. Drain unready API instances. After recovery, retry with the same key and check for exactly one committed receipt. |
| API process dies after commit | Another instance replays the stored result. Verify the warning count changed once and no extra moderation event exists. |
| Data loss or failed deployment | Restore a backup in isolation, check report-to-event links and counts, then rehearse cutover. Use backward-compatible schema changes and keep a rollback image. |

---

## 13 · Protect database capacity

Start with one MongoDB replica set. In production, place one primary and two data-bearing secondaries in separate failure domains. Keep moderation and authorization reads on the primary. Replication provides failover while the primary still handles writes. [11–12]

### The hidden cost of a queue refresh

At 100 staff refreshing every five seconds, the queue alone produces 20 access events per second. Over eight hours that is **576,000 access records**, before detail views, decisions or sign-ins. These figures illustrate the page 12 scenario.

| Workload | Events in eight hours |
| --- | --- |
| Queue refreshes | 576,000 |
| Detail views | 288,000 |
| Moderation decisions | 48,000 |

If 20 polls per second become the dominant cost, pause refreshes on hidden tabs and back off when idle. Keep access history append-only. For long-term storage, separate high-volume access events from decision receipts behind the same admin API. Preserve the full history in an indexed, access-controlled archive under an agreed retention policy.

### Set limits before adding instances

- **Connection budget.** Reuse one MongoClient per process. Four API processes with pools of 20 and two workers with pools of 10 allow up to 100 application connections to the primary. Reserve additional capacity for monitoring, operations and rolling deployments. These are example limits.
- **Overload.** Bound pool waits and cap concurrent statistics queries and plan jobs. Throttle nonessential requests before they starve decisions. Return a retryable error when the service cannot safely complete a command.
- **Resilience.** Test primary failover during a decision. Verify that replay recovers the receipt or completes one fresh transaction. Keep encrypted backups separate and measure restoration time.

> **When to consider sharding**  
> First confirm sustained storage or write pressure after tuning queries and archiving. A post-based partition helps close reports together but spreads a city queue across partitions. Replay both paths with realistic skew and verify uniqueness rules before choosing a shard key.

---

## 14 · Prove the system works

Run Jest or Vitest with Supertest against Express and a clean MongoDB replica set. Control the clock and isolate test databases. Make the first seven rows the core API suite. The brief requires at least five tests, including a permissions test.

### Acceptance tests

| Scenario | Assertions |
| --- | --- |
| 01 · Sign-in | A valid account receives a token. An invalid password, expired token and disabled account fail with 401. |
| 02 · Queue | Combined city, status and reason filters return only matching reports. Equal timestamps on adjacent pages produce no duplicates. |
| 03 · Decision validation | Reject missing or whitespace-only reasons and unknown actions with 400. Leave all business state unchanged. |
| 04 · Authorization | A moderator calling suspend or audit directly gets 403. An admin can suspend and read history. Neither role can edit a log record. |
| 05 · Shared post | Removing a post closes its five open reports, preserves prior closures and leaves other posts alone. Verify the linked before/after event. |
| 06 · Races and retries | Send two different keys for version 7 from separate sessions. Expect one 201 and one 409. Replay the winner for 200. Reuse its key with changed input for 409. |
| 07 · Rollback | Inject an audit insert failure after updating the author. Verify no warning, closure or version change was committed. |
| 08 · Statistics | Recreate page 9. Check local midnight, empty days and correct weighting across cities. |
| 09 · Campaigns | Unit-test all page 10 boundaries. Race two planners for one remaining slot and verify at most one accepts it. |
| 10 · Staff interface | In a browser, complete a decision in three clicks, then check the stale-data and keyboard flows as both roles. |

### Extension 2 · GitHub Actions

For each push or pull request, install locked dependencies, lint, type-check, validate OpenAPI, start a replica set and await primary readiness. Run unit and integration tests before building Angular and Express. A failed step blocks a passing workflow. Use ephemeral CI credentials.

> **Before recording the demo**  
> Test a fresh clone with only the documented configuration. Confirm the seed can run twice without duplicating records and the admin and moderator see different controls.

---

## 15 · Build order and assumptions

ByMap estimates 1.5 to 2 days of actual work. Finish the core before optional features. Keep the growth architecture in documentation until you have evidence that the simpler deployment is insufficient.

### Local deployment

1. **Configure.** Copy the placeholder environment file. Supply local credentials, JWT settings and the MongoDB URI outside Git. Bind the browser entry point to localhost for the demo.
2. **Start.** Target `docker compose up --build`. A MongoDB service runs in replica-set mode. A one-time initializer configures a development member and waits for a writable primary. Use three data-bearing members in production. A single development member gives no failover.
3. **Prepare data.** Create collections and indexes before accepting traffic. Seed with fixed IDs, a reference date and repeatable random values. A completed seed marker prevents reruns from overwriting decisions.
4. **Serve.** Start the API after initialization, serve Angular assets and proxy `/api/v1` through the same origin. Use internal liveness and readiness probes. Readiness requires a usable database and initialized schema.

### A practical implementation sequence

| Stage | Finish line |
| --- | --- |
| First working path | Seed 3 cities, 10 zones, 50 users, 200 posts and 60 reports across 30 days, plus an admin and moderator. Include spam, scam, hateful content and other, shared posts and closed history with matching audit records. |
| Core quality | Wire sign-in, queue, detail and all four decisions. Add role checks, audit history and statistics. Run API tests, including rollback and concurrency. |
| Extensions | Automate the checks in GitHub Actions. Add the bounded campaign simulator and timing tests if the core is stable. |
| Handoff | Document setup, schema, demo account configuration, assumptions, limits, cited sources and actual AI use. Keep credentials out of Git. |

### Future report intake

The test uses seeded reports only. A future ingestion service must update the same post version and insert the report in one transaction. Reject reports on removed posts. A new report after dismissal or warning starts a new review. If a report arrives before a decision commits, a stale version forces the moderator to refresh the count.

---

## 16 · Interview guide and sources

Use the ten-minute interview to demonstrate one believable moderation case. Explain what you implemented, what you tested and which scaling steps remain proposals.

### A ten-minute walkthrough

| Time | Demonstration |
| --- | --- |
| 0–2 min | Sign in as a moderator. Explain the seed, oldest-first queue, filters and detail panel. |
| 2–5 min | Open the same post in two sessions. Decide once, show five closures, then demonstrate a stale decision. Explain the shared post version and retry key. |
| 5–7 min | Show the denied moderator request, then the admin audit history. Reconcile the five closed reports with the dashboard. |
| 7–9 min | Demonstrate the extensions you completed and a passing test run. Explain the 22:00 boundary or an injected audit failure. |
| 9–10 min | Show where a second API instance fits. Name a measurement that would justify background jobs. State any unfinished work. |

**Submission reminder.** Reply within seven calendar days of receiving the task email. Send the public GitHub link and two or three sentences on scope, gaps and next steps. The last commit before the deadline counts. A demo video of up to three minutes is optional.

### Sources and design basis

**Assignment.** ByMap, *Test-PFE-ByMap-PRD-01-EN.pdf*, pp. 1–3, supplied by the candidate. The staff roles, required workflows, stack, submission rules and evaluation criteria come from that brief. The API shape, limits, simulation policy and performance targets are proposed engineering choices.

1. [MongoDB · Transactions and atomicity](https://www.mongodb.com/docs/manual/core/transactions/)
2. [MongoDB · Deployment constraints and write conflicts](https://www.mongodb.com/docs/manual/core/transactions-production-consideration/)
3. [MongoDB Node.js driver · Transactions and retries](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/)
4. [MongoDB · Compound indexes and field order](https://www.mongodb.com/docs/manual/core/indexes/index-types/index-compound/)
5. [MongoDB · Range pagination and consistent sorting](https://www.mongodb.com/docs/manual/reference/method/cursor.skip/)
6. [MongoDB · Date truncation with a time zone](https://www.mongodb.com/docs/manual/reference/operator/aggregation/datetrunc/)
7. [OWASP · REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
8. [OWASP · Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
9. [OWASP · Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
10. [OpenAPI Initiative · OpenAPI Specification 3.0.3](https://spec.openapis.org/oas/v3.0.3.html)
11. [MongoDB · Replica set members and elections](https://www.mongodb.com/docs/manual/core/replica-set-members/)
12. [MongoDB Node.js driver · Connection pool limits](https://www.mongodb.com/docs/drivers/node/current/connect/connection-options/connection-pools/)
