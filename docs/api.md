# REST API guide

[OpenAPI definitions](../contracts/ByMap-OpenAPI.yaml) · [Authentication](authentication.md) · [Transaction examples](moderation.md)

Use a disposable seeded instance for writes. The examples use Bash, curl, jq and Node. The nginx base is `http://localhost:4200/api/v1`. The direct API listens on port 3000. IDs are lowercase 24-character hexadecimal strings. Instants are UTC ISO strings. Avoid shell tracing, verbose curl output and sharing the terminal.

## Endpoint catalogue

| Method and path relative to /api/v1 | Access                       | Input and result                                                                      |
| ----------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------- |
| GET /health                         | Public                       | Process liveness, status ok                                                           |
| GET /ready                          | Public                       | Writable replica-set primary, status ready or HTTP 503                                |
| POST /auth/login                    | Public, throttled            | Username and password → token, lifetime, staff ID and role                            |
| GET /geography                      | Both staff roles             | City and zone selectors                                                               |
| GET /reports                        | Both                         | status (open by default, closed or all), reason, cityId, limit, cursor → oldest first |
| GET /reports/{reportId}             | Both                         | Report, post, author, openReportCount and allowedActions                              |
| POST /reports/{reportId}/decisions  | Both, suspend requires admin | Action, reason, expectedVersion and key → decision receipt                            |
| GET /stats                          | Both                         | from, to, optional cityId → day/city rows and totals                                  |
| GET /audit                          | Admin                        | kind, actorId, limit, cursor → newest first                                           |
| POST /campaigns                     | Admin                        | Title, target, requested UTC instant and key → simulation receipt                     |
| GET /campaigns/{campaignId}         | Admin                        | limit, cursor → plan and recipient outcomes                                           |

## Sign in

Use `moderator` for the first walkthrough. Supply the corresponding generated password at the hidden prompt. The function keeps the bearer value out of command history and normal output.

```bash
base=http://localhost:4200/api/v1
curl -fsS "$base/health"
curl -fsS "$base/ready"
login() {
  local pw
  read -rs -p "Local password for $1: " pw
  printf '\n'
  token=$(printf '%s' "$pw" | jq -Rs --arg user "$1" '{username:$user,password:.}' |
    curl -fsS -H 'Content-Type: application/json' --data-binary @- "$base/auth/login" |
    jq -er '.accessToken')
}
api() {
  printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -H @- "$@"
}
login moderator
api "$base/geography" | jq '.cities'
```

The token lasts 900 seconds. Sign in again after expiry. UI sign-out clears client state. There is no token refresh or logout endpoint.

## Find and decide a report

```bash
city=100000000000000000000002
report=600000000000000000000091
api "$base/reports?status=open&cityId=$city&reason=scam&limit=10"
api "$base/reports/$report" | jq '{post,openReportCount,allowedActions}'
```

For the initial [scenario A](seed-data.md#interview-scenarios), verify version 0, five open reports and permission to remove. This example changes the same records as the [UI demo](demo.md). Choose one path per fresh environment.

```bash
key=$(node -p 'crypto.randomUUID()')
api -H "Idempotency-Key: $key" -H 'Content-Type: application/json' \
  -d '{"action":"remove","reason":"Advance payment requested to claim a prize.","expectedVersion":0}' \
  "$base/reports/$report/decisions"
```

The receipt includes decisionId, postId, action, closedCount, postVersion and closedAt. Expect five closures and post version 1. Other actions are `dismiss`, `warn` and `suspend`. The trimmed reason must contain 1–500 characters. Use the version returned by the current detail response for each new command.

## Statistics and history

```bash
from=$(node -p 'new Date(Date.now()-30*86400000+3600000).toISOString().slice(0,10)')
to=$(node -p 'new Date(Date.now()+86400000+3600000).toISOString().slice(0,10)')
api "$base/stats?from=$from&to=$to" | jq '.totals'
login admin
api "$base/audit?kind=moderation&limit=5" | jq '.items[0]'
```

The sample uses current Tunis time (UTC+1). The API resolves calendar boundaries in Africa/Tunis. Supply 1–90 days, inclusive start and **exclusive** end. The UI end date is inclusive. Use `kind=access`, `moderation` or `campaign` for history. Audit reads expose approved snapshots without private replay data.

## Create and inspect a simulation

```bash
key=$(node -p 'crypto.randomUUID()')
slot=$(node -p 'new Date(Date.now()+86400000).toISOString().slice(0,10)+"T22:30:00Z"')
body=$(jq -nc --arg at "$slot" '{title:"Weekend market",targetType:"city",targetId:"100000000000000000000001",requestedAt:$at}')
plan=$(api -H "Idempotency-Key: $key" -H 'Content-Type: application/json' -d "$body" "$base/campaigns")
printf '%s\n' "$plan" | jq '{simulationOnly,audience,scheduled,capped,candidateAt}'
id=$(printf '%s' "$plan" | jq -er '.campaignId')
api "$base/campaigns/$id?limit=10"
unset token
```

Use a future instant ending in Z, a title of 1–120 trimmed characters, and either city or zone with a matching ID from geography. A capped recipient has no scheduled time. The simulation has no delivery side effects.

## Pagination, retries and errors

- Paged reads return `items` and `nextCursor`. The plan page also includes `plan`. Default limit 25, maximum 100. Pass the opaque cursor URL-encoded with the same filters. A null cursor marks the end. Report reasons are spam, scam, hateful_content and other.
- Both command routes require a UUID Idempotency-Key. HTTP 201 indicates a new command. For a lost response, repeat the identical payload and original key to recover HTTP 200. A different intent requires a new key. On 409 inspect the conflict and reload current state before deciding again.
- Errors use `{code, message, requestId}`. Check 400 for input or cursor errors, 401 for invalid credentials or session, 403 for permissions, 404 for missing resources, 429 for throttling and 503 for unavailable dependencies. Middleware also handles oversized JSON (413), unsupported encoding (415) and unexpected errors (500). Use the request ID for investigation and never paste credentials into logs.
