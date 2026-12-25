# Report statistics

GET /api/v1/stats?from=2026-11-24&to=2026-12-24

Send a bearer token for active staff with statistics.read (admin or moderator). The route uses the shared staff throttle and no-store responses. Missing, invalid, expired and disabled sessions return 401. The permission guard logs one denial on 403. A successful request appends one read_stats event with the request ID before sending the response. Access events never enter the calculations.

Supply from and to once each as real YYYY-MM-DD dates. The inclusive start and exclusive end must span 1–90 calendar days. Optional cityId is a lowercase 24-digit hexadecimal ID. Unknown parameters, repeats and invalid filters return 400 INVALID_FILTER. An unknown but valid ID selects no cities and returns 200 with empty rows, zero counts and a null average.

## Example

GET /api/v1/stats?from=2026-11-24&to=2026-11-25&cityId=100000000000000000000001

```json
{"timezone":"Africa/Tunis","from":"2026-11-24","to":"2026-11-25","rows":[{"day":"2026-11-24","cityId":"100000000000000000000001","received":0,"handled":0,"avgHandlingMs":null}],"totals":{"received":0,"handled":0,"avgHandlingMs":null}}
```

## How the response is built

```mermaid
flowchart TD
  A[Staff GET] --> B[Authentication and permission]
  B --> C[Validate dates and convert to UTC]
  subgraph Snapshot
    D[Sorted city IDs] --> E[Group arrivals by createdAt]
    E --> F[Group closures by closedAt]
  end
  C --> D
  F --> G[Merge counts and durations into complete grid]
  G --> H[Append read_stats]
  H --> I[Return rows and totals]
```

Under apps/api/src/modules/statistics, routes handles HTTP, validation parses strict Zod filters and dates uses Temporal with Africa/Tunis. Calendar arithmetic precedes conversion to BSON Date instants. Both boundaries are resolved independently with the named zone. The service reads only city IDs and grouped results sequentially in one MongoDB snapshot session. Each pipeline in queries matches the UTC range and optional report city before grouping with $dateToString in the same zone. The closure match explicitly checks the partial index date type.

Aggregation maps results by day and city. It emits every local day in ascending order, then each selected city by ascending ID. Missing counts are zero. Memory grows with days × cities. Historical reporting assumes city references remain valid.

- Received counts every report created in the interval, even after removal or dismissal.
- Handled counts closed reports with closedAt in the interval regardless of intake date. One decision closing five reports contributes five durations.
- Each duration is closedAt minus createdAt in milliseconds. For each bucket and for totals, divide summed duration by handled count once. Preserve fractional milliseconds. No closures give null, while simultaneous intake and closure give zero.
- One 60-minute closure and nine 10-minute closures yield (60 + 9 × 10) / 10 = 15 minutes or 900000 ms. Averaging city means would give 35 minutes.

## Measured plans

MongoDB 8 local replica set, 150 reports. Each executionStats run used IXSCAN → FETCH → GROUP, without a collection scan, blocking sort or hint. Days end exclusively on 2026-12-24 except January 2020. Buckets count nonempty database groups before filling gaps. Times are individual observations in milliseconds.

| Window | Metric | Index | Docs | Keys | ms | Buckets |
| --- | --- | --- | --- | --- | --- | --- |
| 30 days | Received | createdAt, _id | 150 | 150 | 49 | 96 |
| 30 days | Handled | status, createdAt, _id | 90 | 90 | 21 | 57 |
| Last 7 days | Received | createdAt, _id | 35 | 35 | 1 | 24 |
| Last 7 days | Handled | closedAt, cityId | 0 | 0 | 2 | 0 |
| Tunis 30 days | Received | createdAt, _id | 150 | 150 | 1 | 22 |
| Tunis 30 days | Handled | status, cityId, createdAt, _id | 24 | 24 | 2 | 14 |
| January 2020 | Received | createdAt, _id | 0 | 0 | 1 | 0 |
| January 2020 | Handled | closedAt, cityId | 0 | 0 | 1 | 0 |
| 90 days | Received | createdAt, _id | 150 | 150 | 2 | 96 |
| 90 days | Handled | status, createdAt, _id | 90 | 90 | 3 | 57 |

MongoDB chose status prefixes for broad closure windows. The handled match never restricts createdAt. Tunis intake still examined the full period. Repeat with representative volume and city skew before adding an index. These timings cannot predict production throughput.

## Growth

If live grouping becomes expensive, store one record per unique cityId and local day with received, handled, totalHandlingMs and refreshedAt. Recompute affected intake and closure days from a consistent source snapshot, including zero buckets. Compare sums of both counts and duration against independent report queries at the same cutoff. Publish a validated generation atomically, retaining the previous generation for rollback. Replace complete buckets on retry to prevent double counting. Revisit days changed after the cutoff and expose freshness. This is a future option only.

## Angular dashboard

Both staff roles have statistics.read. The lazy features/statistics page uses a typed reactive form, route query parameters and a cancellable HTTP read. The workspace shares one geography lookup across queue and statistics. Apply commits inclusive calendar dates. The URL and API both use inclusive from and exclusive to. Back and forward restore those selections. Quick ranges include today in Africa/Tunis. Calendar arithmetic uses UTC components on day labels to avoid browser timezone offsets. Clear restores 30 days across cities.

For the original local database choose Demo period. The loopback-only shortcut uses the last included seed day in statistics/demo.ts, one day before SEED_REFERENCE_DATE. For a fresh default seed use Last 90 days or enter custom dates spanning the previous 30 completed days through today. It issues an ordinary API request. An empty interval retains the zero totals and missing mean.

The KPI cards use server totals. The SVG connects daily sums in date order with straight segments, preserving zero buckets. Hover for counts or expand Daily data. Grouped bars and the performance table use the same city sums. For each city, sum each mean in milliseconds times its closure count and divide by all closures before rounding for display. Zero milliseconds displays as 0s. Without closures the mean displays as an em dash. Arrivals and closures can refer to different cohorts.
