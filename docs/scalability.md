# Performance and scaling

## Current implementation

The API keeps no server session table. Each authenticated request checks the current staff document. The API process shares a Mongoose connection with a configurable maximum pool size of 20 by default, a two-second pool wait and a five-second selection timeout. Login and staff throttles are process-local.

Queue reads use projections, compound indexes and a signed cursor over creation time and ID. One extra document determines whether a next page exists. The [index table](database.md#secondary-indexes) describes the filters. The statistics endpoint bounds requests to 90 Tunis days and runs two grouped queries on a snapshot. Angular loads feature routes lazily and cancels superseded requests. Docker packages the API separately from nginx and the web bundle.

A conditional post version update, atomic increments, transactional audit receipts and a global planner revision guard concurrent writes. The simulator evaluates both earlier and later reservations. One global revision makes concurrent planning safe but limits write throughput.

## Measured local workload

Run `npm run benchmark` against a local replica set. The guarded fixture uses 1,000 residents, 5,000 posts, 10,000 reports (9,910 open) and 89 historical decisions. No demonstration records are modified.

Windows, Node 22.24 and Docker MongoDB 8. One warmup and 20 sequential authenticated Supertest loopback requests per operation. Median uses the middle pair and p95 uses nearest rank. There were zero request errors. The following database figures come from separate execution plans and cannot be subtracted from HTTP times.

The fixture uses deterministic relationships, dates and report distributions. Each run generates its own database namespace, secrets and command keys. Cleanup targets only that namespace. The bytes column reports the final response for each operation. The execution plans show documents examined, keys examined and elapsed milliseconds.

| Operation   | Median / p95 (ms) | Bytes | Separate execution plan (documents / keys / ms)                             |
| ----------- | ----------------: | ----: | --------------------------------------------------------------------------- |
| Queue       |     16.73 / 21.43 |  5064 | status, createdAt, id · 26 / 26 / 2                                         |
| City        |     17.15 / 19.51 |  5064 | status, cityId, createdAt, id · 26 / 26 / 0                                 |
| City + spam |     20.08 / 22.13 |  4992 | status, cityId, createdAt, id · 101 / 101 / 1                               |
| Cursor      |     17.19 / 21.09 |  5064 | queue index · 51 / 51 / 5                                                   |
| Detail      |     22.44 / 25.78 |   615 | postId, status · 5 / 5 / 1                                                  |
| 30 days     |     56.07 / 72.92 | 15911 | createdAt, id · 10000 / 10000 / 41. Closures used queue index · 90 / 90 / 5 |
| History     |     32.47 / 71.73 |  6408 | descending at, id · 26 / 26 / 0                                             |
| Simulation  |    75.10 / 124.65 |   268 | cityId, status · 204 / 204 / 0. Partial userId, scheduledAt · 0 / 408 / 2   |

The simulation persisted a complete plan for 204 active recipients. The 30-day statistics query scanned all arrivals but relatively few closures. A different closure rate could change the query plan.

The initial production bundle measured 401.53 kB raw and 87.48 kB estimated transfer. The workload measures local latency under low concurrency. It does not model WAN latency, failover, traffic spikes or a mature closure distribution. Compare percentiles under representative load before adding indexes or infrastructure.

## Proposed evolution

1. **Measure and recover.** Centralize structured request logs with redaction. Track p95 latency, response codes, pool waits, index scans, transaction aborts, replica lag and planning time. Alert on sustained errors or missed service targets. Encrypt backups, define recovery objectives and rehearse restores including audit receipts and reservations.
2. **Scale reads.** Place identical API replicas behind a load balancer with explicit trusted proxies. Share signing configuration and move rate counters into Redis. Limit aggregate connection pools to the database connection budget. Cache versioned geography briefly. Keep current staff permissions and command state authoritative in MongoDB.
3. **Improve resilience.** Use a multi-member replica set across failure domains. Keep moderation and scheduling on the primary with majority commits. Only allow secondary reads where documented staleness is acceptable. Pre-aggregate daily city counts, total handling duration and handled counts. Rebuild complete buckets idempotently, include late closures and reconcile against source data.
4. **Separate expensive work.** If audience sizes outgrow transaction limits, commit a campaign intent and outbox record together. Queue bounded batches for background workers. Deduplicate by campaign and recipient, use leases with fencing for distributed scheduling and serialize overlapping city and zone reservations per resident. Recheck both sides of the rolling window inside the reservation transaction. Publish a final plan only after reconciliation.
5. **Consider partitioning last.** Measure hot cities and cross-city queries before choosing a shard key. Co-locating reports by post helps closure writes but complicates global oldest-first reads. Preserve global actor/key uniqueness and version checks when partitioning. Retain the same retry key across load-balanced retries.

These are deployment options. Redis, queues, background delivery, sharding and distributed schedulers are absent from the current stack.
