# Staff authentication

## Configuration

Keep the repository root .env private. Set JWT_SIGNING_SECRET to 32 cryptographically random bytes encoded as 64 hexadecimal characters. Startup refuses an absent or malformed key. Generate it once per environment. All replicas must use the same secret, issuer and audience. Do not reuse demo secrets elsewhere.

| Variable            | Default               | Purpose                               |
| ------------------- | --------------------- | ------------------------------------- |
| JWT_SIGNING_SECRET  | required              | HS256 signing and verification        |
| JWT_ISSUER          | bymap-api             | Expected iss                          |
| JWT_AUDIENCE        | bymap-staff           | Expected aud                          |
| LOGIN_IP_LIMIT      | 30                    | Attempts per source IP                |
| LOGIN_ACCOUNT_LIMIT | 8                     | Attempts per normalized username      |
| LOGIN_WINDOW_MS     | 900000                | Both counter windows, in milliseconds |
| TRUSTED_PROXY_IP    | unset outside Compose | Single trusted nginx IPv4 address     |

## Login

POST /api/v1/auth/login accepts only JSON with two strings. The username is limited to 80 characters, trimmed and lowercased. Supply the password exactly as configured, including any whitespace, with length 1–256. This illustrative payload uses a placeholder.

```json
{ "username": "moderator", "password": "<local-password>" }
```

Example 200 response with a redacted token and a synthetic staff ID

```json
{
  "accessToken": "<redacted>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "staffId": "400000000000000000000002",
  "role": "moderator"
}
```

The login service queries only staff and explicitly selects the hash for Argon2id verification. It verifies a random dummy hash for unknown staff. Anonymous, incorrect and inactive credentials share the same 401 response. Responses carry Cache-Control no-store. No refresh or registration route exists.

## Request flow

```mermaid
sequenceDiagram
    participant C as Staff client
    participant A as Express
    participant D as MongoDB
    C->>A: POST /api/v1/auth/login
    A->>A: Check IP, validate body, check account limit
    A->>D: Select staff and hash
    D-->>A: Staff or no match
    A->>A: Verify Argon2id and active status
    alt Valid credentials
        A->>A: Sign short-lived JWT
        A->>D: Append login success
        A-->>C: 200 session after write
    else Invalid credentials
        A->>D: Append failure or denial
        A-->>C: 401 generic error
    end
    C->>A: Protected request with Bearer header
    A->>A: Verify JWT claims and signature
    A->>D: Find active staff by subject
    D-->>A: Current identity
    alt Permission granted
        A->>A: Invoke handler
    else Permission denied
        A->>D: Append access denial
        A-->>C: 403 after write
    end
```

## Tokens and authorization

Only HS256 tokens of type JWT are accepted. The jose verifier checks signature, issuer, audience, issued-at, expiration, maximum age and the required subject and unique token ID. The subject is a lowercase 24-digit hexadecimal ObjectId. The token ID is a UUID. Expiration is exactly 900 seconds after issuance. Future issuance times are rejected. The role in the session is a display hint.

Protected routes install auth.requireAuth first, followed by requirePermission with a named permission. The identity on req.identity contains staffId, username, displayName and the current role. Each authenticated request performs one projected active-account lookup. Role changes and disabling take effect on the next request. Do not cache permissions in the JWT. For moderation, validate the requested action and check can(identity.role, decisionPermission(action)) before applying changes. Use the same permission definitions inside future services.

| Permission       | Moderator | Admin |
| ---------------- | --------- | ----- |
| reports.read     | Yes       | Yes   |
| reports.dismiss  | Yes       | Yes   |
| reports.remove   | Yes       | Yes   |
| reports.warn     | Yes       | Yes   |
| statistics.read  | Yes       | Yes   |
| reports.suspend  | No        | Yes   |
| audit.read       | No        | Yes   |
| campaigns.create | No        | Yes   |
| campaigns.read   | No        | Yes   |

The live API protects geography, report reads, decisions, statistics and administrator audit history. Login and operational probes remain public. Test-only permission probes are never mounted on the live API.

## Errors and audit

Errors contain code, message and requestId. X-Request-Id correlates the response, structured log and event.

| HTTP | Code                   | Meaning                                                          |
| ---- | ---------------------- | ---------------------------------------------------------------- |
| 400  | BAD_REQUEST            | Invalid JSON, fields, types or lengths                           |
| 401  | INVALID_CREDENTIALS    | Staff login rejected                                             |
| 401  | UNAUTHORIZED           | Missing or invalid bearer token, deleted or disabled account     |
| 403  | FORBIDDEN              | Permission denied                                                |
| 413  | PAYLOAD_TOO_LARGE      | Auth body exceeds 8 KiB                                          |
| 415  | UNSUPPORTED_MEDIA_TYPE | Unsupported encoding                                             |
| 429  | RATE_LIMITED           | Wait Retry-After seconds                                         |
| 503  | AUTH_UNAVAILABLE       | Required lookup, verification, signing or audit operation failed |

Login events use success, failure or denied. A valid password for an inactive account produces a denial. Unknown login actors are null. An authenticated permission denial records access_denied and a route target ID when available. Events use UTC dates, the current role, request ID and empty state snapshots. Required audit failures return 503. Malformed and throttled requests stop before credential checks. Logs include request metadata only. Do not put credentials in URLs.

## Deployment limits

Helmet and a single configured CORS origin apply to the API. The direct API ignores forwarding headers from untrusted peers. Compose assigns nginx 172.29.241.3 on a dedicated proxy network. nginx overwrites X-Forwarded-For with the socket address and removes Forwarded. Change both the trusted address and network configuration if the subnet conflicts locally. Use HTTPS outside local development.

Both in-memory limits count successful and failed attempts. IP limits apply before username validation and account limits follow normalization. Restarting clears counters. For multiple instances, configure a shared express-rate-limit store with separate counter namespaces, atomic increments and expiration. Signing and verification require no server-side session store. Clock synchronization is required. A copied token can be used until expiry while its account remains enabled. Replacing the signing secret invalidates existing tokens. There is no per-token revocation list.

## Angular workspace

Start Docker Compose with `docker compose up --build -d --wait`. Visit http://localhost:4200/login for nginx or run `npm run preview` and visit http://localhost:4300/login for Angular development. Both proxy relative /api/v1 requests to Express. Use a seeded staff account and its locally configured password. Keep the development-only /ui-preview separate from authenticated use. Its role selector changes presentation only.

The standalone login form normalizes the username, preserves all password whitespace, focuses invalid controls and blocks duplicate submissions. After a failure it clears the password. Angular displays the submitted normalized username and initials alongside the returned role. No display name is inferred.

```mermaid
sequenceDiagram
  actor Operator
  participant UI as Angular
  participant API as Express
  participant DB as MongoDB
  Operator->>UI: Submit username and password
  UI->>API: POST /api/v1/auth/login
  API->>DB: Verify active staff and audit login
  API-->>UI: Bearer token, lifetime, staff ID and role
  UI->>UI: Keep session in memory and start timer
  UI->>API: GET reports and geography with bearer header
  API->>DB: Recheck account and permission, read and audit
  API-->>UI: Oldest open reports and city names
  UI-->>Operator: Show moderation queue
  alt Deadline reached or protected 401
    UI->>UI: Clear session and timer
    UI-->>Operator: Login with expiry notice
  else Sign out
    UI->>UI: Clear session and replace navigation
    UI-->>Operator: Login
  end
```

### State and routing

AuthService holds a private signal and exposes computed identity, role and permissions. No password or bearer token is written to persistent browser storage, cookies, URLs or logs by the app. The sidebar preference is independent. Reloading, or opening a new tab, requires signing in again. Browser password managers are controlled by the user. In-memory state still needs protection against malicious same-origin scripts.

The guest guard redirects an authenticated visit to /login to /reports. The reports.read guard checks expiry and permissions before entering the workspace. Return navigation accepts only /reports with recognized filter values and an optional #content anchor. Other values fall back to /reports. Only Moderation is implemented for now. Future navigation uses the permission matrix above. Client-side visibility does not authorize requests. Express checks the active account and current role for every protected operation.

The interceptor adds a bearer header only to known protected paths on the current origin under /api/v1. It excludes login, assets and external origins and preserves explicit Authorization headers. A 401 for the current bearer clears that session once. Responses associated with obsolete tokens cannot end a newer session. Login 401 gives generic credential feedback. Permission denials, rate limits, connection errors and service failures retain the session. The UI delays manual retry according to Retry-After and never automatically repeats a login.

Expiry uses expiresIn with checks on navigation, requests, page restoration and visibility changes. Logout cancels the timer, removes the session and leaves the queue, destroying its component-local data and cancelling pending reads. A previously issued JWT remains valid on the server until its expiry unless an account or server-side control rejects it. No refresh or revocation endpoint is used.

### Browser tests

Run `npm run test:web` with Playwright Chromium installed and the local MongoDB replica set running. The authentication suite launches a loopback Express server with a fresh signing secret and disposable database, and forwards test API requests there. Test passwords are generated per worker. Controlled clocks exercise delayed visibility and replacement timers. Avoid enabling traces or request recording around credentials. No moderation action is part of the login workflow.
