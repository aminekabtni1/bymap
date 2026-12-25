# Performance and scaling

## Current implementation

The API keeps no server session table. Each authenticated request checks the current staff document. The API process shares a Mongoose connection with a configurable maximum pool size of 20 by default, a two-second pool wait and a five-second selection timeout. Login and staff throttles are process-local.

Queue reads use projections, compound indexes and a signed cursor over creation time and ID. One extra document determines whether a next page exists. The [index table](database.md#secondary-indexes) describes the filters. The statistics endpoint bounds requests to 90 Tunis days and runs two grouped queries on a snapshot. Angular loads feature routes lazily and cancels superseded requests. Docker packages the API separately from nginx and the web bundle.

A conditional post version update, atomic increments, transactional audit receipts and a global planner revision guard concurrent writes. The simulator evaluates both earlier and later reservations. One global revision makes concurrent planning safe but limits write throughput.

## Measured local workload

These are the [Step 13 measurements](quality-review.md#controlled-measurements), not a new capacity test. Run `npm run benchmark` against a local replica set. The guarded fixture uses 1,000 residents, 5,000 posts, 10,000 reports (9,910 open) and 89 historical decisions. No demonstration records are modified.

Windows, Node 22.24 and Docker MongoDB 8. One warmup and 20 sequential authenticated Supertest loopback requests per operation. Median uses the middle pair and p95 uses nearest rank. There were zero request errors. The following database figures come from separate execution plans and cannot be subtracted from HTTP times.

| Operation         | Median ms | p95 ms | Representative database work                                |
| ----------------- | --------: | -----: | ----------------------------------------------------------- |
| Queue             |     16.73 |  21.43 | 26 documents                                                |
| City              |     17.15 |  19.51 | 26 documents                                                |
| City and spam     |     20.08 |  22.13 | 101 documents                                               |
| Next cursor       |     17.19 |  21.09 | 51 documents                                                |
| Detail            |     22.44 |  25.78 | 5 reports on the post                                       |
| 30-day statistics |     56.07 |  72.92 | 10,000 arrivals and 90 closures                             |
| Audit             |     32.47 |  71.73 | 26 events                                                   |
| City simulation   |     75.10 | 124.65 | 204 active users, 408 reservation keys, full plan persisted |

The initial production bundle measured 401.53 kB raw and 87.48 kB estimated transfer. The workload measures local latency under low concurrency. It does not model WAN latency, failover, traffic spikes or a mature closure distribution. Compare percentiles under representative load before adding indexes or infrastructure.

## Proposed evolution

1. **Measure and recover.** Centralize structured request logs with redaction. Track p95 latency, response codes, pool waits, index scans, transaction aborts, replica lag and planning time. Alert on sustained errors or missed service targets. Encrypt backups, define recovery objectives and rehearse restores including audit receipts and reservations.
2. **Scale reads.** Place identical API replicas behind a load balancer with explicit trusted proxies. Share signing configuration and move rate counters into Redis. Limit aggregate connection pools to the database connection budget. Cache versioned geography briefly. Keep current staff permissions and command state authoritative in MongoDB.
3. **Improve resilience.** Use a multi-member replica set across failure domains. Keep moderation and scheduling on the primary with majority commits. Only allow secondary reads where documented staleness is acceptable. Pre-aggregate daily city counts, total handling duration and handled counts. Rebuild complete buckets idempotently, include late closures and reconcile against source data.
4. **Separate expensive work.** If audience sizes outgrow transaction limits, commit a campaign intent and outbox record together. Queue bounded batches for background workers. Deduplicate by campaign and recipient, use leases with fencing for distributed scheduling and serialize overlapping city and zone reservations per resident. Recheck both sides of the rolling window inside the reservation transaction. Publish a final plan only after reconciliation.
5. **Consider partitioning last.** Measure hot cities and cross-city queries before choosing a shard key. Co-locating reports by post helps closure writes but complicates global oldest-first reads. Preserve global actor/key uniqueness and version checks when partitioning. Retain the same retry key across load-balanced retries.

These are deployment options. Redis, queues, background delivery, sharding and distributed schedulers are absent from the current stack.
