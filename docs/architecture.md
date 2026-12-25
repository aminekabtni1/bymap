# How the backoffice works

[Quick start](../README.md) · [Data model](database.md) · [Decisions](technical-decisions.md) · [Scaling](scalability.md)

This describes the running application. [Original system design](ByMap-System-Design.md) includes proposals beyond this assessment.

## 1. System context

```mermaid
flowchart LR
  M[Moderator] --> UI[Angular staff console]
  A[Administrator] --> UI
  UI -->|JSON over HTTP| API[Express API]
  API -->|Mongoose| DB[(Synthetic MongoDB data)]
  API -->|Plan and counts| UI
```

Staff operate on synthetic resident data. Residents have no login. Campaigns stop at a persisted simulation. There is no external messaging provider.

## 2. Angular composition

```mermaid
flowchart TD
  R[Router] --> L[Login]
  R --> G[Session and permission guards]
  G --> S[Staff shell and navigation]
  S --> Q[Moderation queue and detail]
  S --> T[Statistics and SVG charts]
  S --> H[Audit list and comparison]
  S --> C[Campaign configuration and plan]
  Q & T & H & C --> HTTP[Feature clients and HttpClient]
  HTTP --> I[Bearer interceptor]
  L --> Auth[In-memory staff session]
  Auth --> I
```

[Routes](../apps/web/src/app/routes.ts) load standalone features on demand. Shared UI controls handle presentation. Features own their filters, request states and forms. The closed-over session stays in memory. Only eligible same-origin API paths receive a bearer header. The separate design preview is excluded from production.

## 3. Express modules

```mermaid
flowchart TD
  Server[server.ts] --> App[app.ts]
  Server --> Routes[routes.ts]
  App --> Probes[Health and readiness]
  App --> Routes
  Routes --> Auth[Auth and staff]
  Routes --> Mod[Moderation and geography]
  Routes --> Stats[Statistics]
  Routes --> Audit[Audit history]
  Routes --> Plan[Campaign simulation]
  Mod --> Domain[Posts, reports and residents]
  Stats --> Domain
  Plan --> Domain
  Mod & Plan & Auth & Stats --> Events[Audit persistence]
  Audit --> Events
```

[Server startup](../apps/api/src/server.ts) owns configuration, the connection and shutdown. [App creation](../apps/api/src/app.ts) also works with Supertest. [Route assembly](../apps/api/src/routes.ts) shares authentication middleware and supplies the business clock. Services coordinate models and sessions. Boundary mappers keep private fields out of public responses. A single npm lockfile pins the two workspaces.

## 4. Request lifecycle

```mermaid
flowchart LR
  Req[Request] --> ID[Request ID and timing]
  ID --> P[Helmet, CORS and body limits]
  P --> R[Route and applicable guards]
  R --> V[Validate input]
  V --> D[Domain operation]
  D --> Out[Public JSON]
  R & V & D --> E[Central error handler]
  E --> Err[Code, message and request ID]
```

Zod checks configuration and request fields. Mongoose checks document invariants. Query filters are constructed from validated fields. Login JSON is limited to 8 KB and general JSON to 100 KB. Pino records request metadata and status. Correlate failures using the request ID. Avoid logging payloads, credentials and raw database errors.

## 5. Identity and permissions

```mermaid
sequenceDiagram
  participant UI as Angular
  participant API as Express
  participant DB as MongoDB
  UI->>API: Submit staff credentials
  API->>DB: Look up normalized username
  API->>API: Verify Argon2id and active status
  API->>DB: Append login outcome
  API-->>UI: Signed token or generic failure
  UI->>API: Protected request with bearer
  API->>API: Verify algorithm, issuer, audience and lifetime
  API->>DB: Load active staff and current role
  API->>API: Check permission for operation
  API-->>UI: Result, 401 or 403
```

The [permission table](../apps/api/src/modules/auth/permissions.ts) is authoritative. A moderator cannot grant themselves suspension or audit access by changing the UI. JWT lifetime is 900 seconds. Logout clears the client session. See [authentication](authentication.md) for token boundaries and login throttles.

## 6. Moderation transaction

```mermaid
sequenceDiagram
  participant UI as Operator
  participant API as Decisions service
  participant DB as MongoDB session
  UI->>API: Action, reason, expectedVersion and key
  API->>API: Validate and authorize
  API->>DB: Start transaction and find actor-key receipt
  alt Same command already committed
    API-->>UI: Stored receipt, 200
  else Key reused for different command
    API-->>UI: Conflict, 409
  else New command
    API->>DB: Read report, post, author and open count
    API->>DB: Match published post and version, increment version
    API->>DB: Apply author effect if required
    API->>DB: Close all open siblings with one decision ID
    API->>DB: Insert snapshots and receipt
    API->>DB: Commit
    API-->>UI: New receipt, 201
  end
```

A changed version, unexpected closure count or failed audit insert aborts the write. The driver handles eligible transaction retries within a deadline. A competing unique-key insert can be resolved by reading the committed receipt after abort. [Decision implementation](../apps/api/src/modules/moderation/decisions.ts)

## 7. Audit persistence

```mermaid
flowchart LR
  M[Moderation] --> TX[Command transaction]
  C[Campaign] --> TX
  TX --> E[(auditEvents)]
  A[Login and access outcomes] --> E
  E --> S[Select page]
  S --> DTO[Public event mapper]
  DTO --> H[Administrator]
  S -->|After selection| Log[Append read access once]
  Log --> E
```

History reads select a page before appending their own access event. Appending is an internal insert and does not invoke the read route recursively. No public update or delete operation exists. Database grants would be needed to constrain privileged writers. [Audit fields and retention](audit.md)

## 8. Statistics

```mermaid
flowchart TD
  Dates[Tunis civil days] --> Interval[UTC half-open interval]
  Interval --> SS[Snapshot session]
  SS --> A[Group arrivals by createdAt and city]
  SS --> B[Group closures by closedAt and city]
  A & B --> Merge[Fill missing day and city buckets]
  Merge --> Totals[Counts and weighted means]
  Totals --> Charts[Charts and table alternatives]
```

The aggregates run sequentially against the same snapshot. Handling duration is summed before division by the number handled. Zero closures yield a null mean. [Statistics examples](statistics.md)

## 9. Campaign planning

```mermaid
flowchart TD
  Request[Admin command] --> Check[Check replay and future time]
  Check --> Lock[Increment shared planner revision]
  Lock --> Slot[Adjust to Tunis sending hours]
  Slot --> Group[Active city or zone residents]
  Group --> Read[Read adjacent scheduled reservations]
  Read --> Cap{Would any rolling day contain three?}
  Cap -->|Yes| Block[Capped without a slot]
  Cap -->|No| Reserve[Scheduled at candidate time]
  Block & Reserve --> Save[Commit campaign, items, audit and revision]
```

The diagram follows a new command. The planner revision forces competing writers to re-evaluate membership and reservations on transaction retry. A capped item never consumes capacity. [Scheduling examples](campaigns.md)

## 10. Local deployment

```mermaid
flowchart LR
  Browser[Browser] -->|4200| Web[nginx and Angular]
  Web -->|API proxy| API[Express port 3000]
  Host[Local tools] -->|3000| API
  API -->|mongo:27017| M[(MongoDB rs0)]
  M --> Disk[Named volume]
  Host -->|27017 direct connection| M
```

[Compose](../compose.yml) waits for a writable primary before API startup. The API image initializes indexes and optionally seeds before listening. The web container waits for API readiness. Host bindings use loopback. The proxy replaces forwarded client information. Environment settings are documented in [.env.example](../.env.example). SIGINT and SIGTERM stop HTTP acceptance and close the shared connection.

## 11. Continuous integration

```mermaid
flowchart LR
  Event[Main push, PR or manual dispatch] --> Q[Quality and contract]
  Event --> A[API and replica set]
  Event --> W[Chromium, axe and replica set]
  Event --> B[Production builds]
  Event --> S[Dependency audits]
  Event --> D[Compose integration]
```

Six independent jobs use the locked dependencies. The [CI guide](ci.md) explains the guarded fixtures, temporary secrets and sanitized reports.

## Why one backend

A decision needs consistent post, user, report and event writes. One process can pass a session through the relevant modules and fail atomically. Independent network services would require more coordination and failure recovery. Start by measuring query load and scaling identical API instances. The first candidates for asynchronous work are statistics rollups and large campaign plans.

## References

[Angular routing](https://angular.dev/guide/routing) · [Express error handling](https://expressjs.com/en/guide/error-handling.html) · [MongoDB transactions](https://www.mongodb.com/docs/manual/core/transactions/) · [Mongoose transactions](https://mongoosejs.com/docs/transactions.html) · [Playwright assertions](https://playwright.dev/docs/test-assertions) · [GitHub Actions](https://docs.github.com/en/actions)
