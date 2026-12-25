# Local ByMap demo

## Setup

Use the local single-member replica set. Keep the root .env private and ignored. On a new checkout copy .env.example to .env, enable SEED_ENABLED=true, and choose two distinct random passwords of at least 12 characters. SEED_ADMIN_PASSWORD belongs to admin and SEED_MODERATOR_PASSWORD to moderator. Both accounts are active. The role matches the username. Only salted Argon2id hashes are persisted. Use POST /api/v1/auth/login as described in [authentication](authentication.md). Changing .env after seeding does not rotate accounts.

With Docker use `docker compose up --build`. Compose waits for the writable primary, runs the index initializer, optionally seeds, then starts Express and nginx. Automatic seed is off by default. For local development use the following from the repository root.

```sh
npm ci
docker compose up -d --wait mongo
npm run db:indexes
npm run db:seed
npm run db:validate
npm run db:validate -- --initial
```

Use the last command only for an untouched fixture. Normal validation checks persistent IDs, relationships, timestamps, roles, decision membership, snapshots and current state while allowing later decisions. Initial validation also checks original totals, category and status quotas, coverage, order and demonstration states. Both commands return a nonzero status on integrity errors. Day counts use Africa/Tunis. The mean in minutes weights each closed report equally.

## Dataset

The five cities each have four illustrative zones. These are application labels rather than official boundaries. All 100 aliases are fictional. The 500 posts use original local templates with 200 Tunisian Arabic, 175 French, 75 English and 50 Arabizi entries. Repeated offers and unfair flags are intentional. No external service or personal data is needed.

| City        | Reports |
| ----------- | ------: |
| Tunis       |      35 |
| Sousse      |      30 |
| Sfax        |      30 |
| Mahdia      |      27 |
| Sidi Bouzid |      28 |

The 150 reports include 60 spam, 45 scam, 15 hateful_content and 30 other. There are 60 open and 90 closed reports. The 89 successful decisions comprise 28 dismissals, 27 removals, 29 warnings and 5 suspensions. One removal covers two reports. The two staff accounts act only on synthetic posts. Only the administrator suspends. Each decision updates the post version, closes the group at one instant and captures the prior and resulting author and post states. The older 18 days form the handled history and the remaining 12 model an open backlog.

## Reproduction and safety

SEED_REFERENCE_DATE optionally selects an exclusive YYYY-MM-DD boundary at Tunis midnight. It defaults to the current Tunis date and cannot be in the future. The previous 30 completed days contain 3–7 reports each. A fixed integer generator seeded with 202701 controls variation. IDs encode a collection prefix and a zero-padded decimal sequence. Reproduction uses the same date, templates and seed. Argon2 salts vary independently.

The local CLI allows bymap on loopback or the Compose mongo host on port 27017 in enabled development, demo or test environments. Never point it at a tunnel or production. Seed batches and the bymap-v1 marker in seedMetadata commit together with majority write concern. The marker stores the original boundary in epoch milliseconds. Repeated runs verify the existing dataset without updating documents. An unmarked nonempty dataset or an invalid marked dataset stops initialization. Inspect the database and restore a consistent backup or use a separate clean development environment. There is no automatic reset.

## Interview scenarios

Sort open reports by createdAt then _id ascending. Use the IDs below in MongoDB as ObjectId values. For the race, open a different report from F in each session before either decision. G is independent of A.

| Scenario | Post                       | Reports                                                                                                                                    | Expected initial state                                             |
| -------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| A        | `500000000000000000000091` | `600000000000000000000091`, `600000000000000000000092`, `600000000000000000000093`, `600000000000000000000094`, `600000000000000000000095` | Suspicious advance fee, first five queue entries                   |
| B        | `500000000000000000000096` | `600000000000000000000096`                                                                                                                 | Legitimate bookshop offer for dismissal                            |
| C        | `500000000000000000000097` | `600000000000000000000097`                                                                                                                 | Active author with one warning                                     |
| D        | `500000000000000000000098` | `600000000000000000000098`                                                                                                                 | Active author with two warnings for admin suspension               |
| E        | `500000000000000000000001` | `600000000000000000000001`, `600000000000000000000002`                                                                                     | Removed promotion, both reports closed by one decision             |
| F        | `500000000000000000000099` | `600000000000000000000099`, `600000000000000000000100`                                                                                     | Two open reports for a concurrent decision race                    |
| G        | `500000000000000000000101` | `600000000000000000000101`                                                                                                                 | Unrelated carpool question, keep as a control                      |
| H        | `500000000000000000000003` | `600000000000000000000003`                                                                                                                 | Film screening reported at 23:40 and dismissed at 01:45 Tunis time |

The removal decision for E is `700000000000000000000001`. H uses `700000000000000000000003`. Use the [moderation API](moderation.md) on a disposable copy to rehearse decisions.
