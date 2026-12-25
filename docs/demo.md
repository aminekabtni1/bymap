# Evaluator walkthrough · 8 minutes

Use a **new, disposable clone**. Allow time for the first image build before starting the presentation. The steps below change the fixture. Keep the development stack stopped if it owns the same ports or subnet.

## Prepare a rehearsal

From the new clone, follow the [README environment step](../README.md#run-a-local-demo) once. Leave `SEED_REFERENCE_DATE` blank. Use a unique project for this rehearsal instead of the unqualified startup command.

```sh
docker compose -p bymap-rehearsal-01 up --build -d --wait
docker compose -p bymap-rehearsal-01 exec -T api node apps/api/dist/scripts/seed.js --validate --initial
```

Use a different unused name if this project already exists. Initialization should report no violations. In your local editor read the two generated passwords from `.env`. Avoid displaying this file during the presentation. Open [the console](http://localhost:4200/login).

## 0–2 min · Establish the baseline

1. Sign in as **moderator**. Expect Moderation and Statistics in the navigation. Audit History and Campaigns are absent.
2. Choose Statistics → **Last 90 days**. Expect 150 received, 90 handled, an average of 34m 59s and 13 handled in Sousse. A new seed covers the previous 30 completed Tunis days. The wider range includes today's decisions. The historical Demo period preset is for a different fixture.
3. Return to Moderation. Filter to Open, Scam and Sousse. Locate report **#000091**. Clear the filters to see its four siblings and the unrelated **#000101** control. The oldest open report concerns a French tablet offer requesting a reservation fee. Inspect other posts for Arabic and French text. See [stable scenarios](seed-data.md#interview-scenarios).

## 2–4 min · Decide once

| Click | Action                                                                                            | Expected result                                                                                                   |
| ----- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1     | Review #000091                                                                                    | Published post, five open reports, no suspension option                                                           |
| 2     | Remove post                                                                                       | Focused justification field and a five-report impact warning. Empty or whitespace-only input cannot be submitted. |
| 3     | After typing “The post asks residents for advance payment to claim a prize.”, confirm the removal | Success message for five reports. The queue moves to #000096.                                                     |

The five reports #000091–#000095 now share one decision. Open reports drop from 60 to 55. #000101 remains open. Filter to Closed to inspect historical content without another decision. Switch back to Statistics → Last 90 days. Expect **150 received, 95 handled and 18 handled in Sousse**. Average duration depends on the time of the live decision.

## 4–6 min · Verify accountability

1. Use Account → Sign out. Sign in as **admin**. Choose Audit History and filter Event type to Moderation. Open the newest removal. Expect the moderator, the written reason, the target ending 000091 and a comparison showing published → removed, open reports 5 → 0 and version 0 → 1. The log offers no edit or delete operation.
2. In Moderation review **#000098**. This active author already has two warnings. Show **Suspend author** and close the panel without submitting to keep the audience unchanged. An actual suspension requires its own reason and will exclude the resident from future plans.

## 6–8 min · Exercise the optional simulator

In Campaigns choose **City → Tunis**. Enter a different short title for each simulation. Use tomorrow's date in Tunis for all three. After each plan choose **Create another simulation**.

| Requested time | Expected plan on an untouched audience                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 09:00          | 24 scheduled, 0 capped                                                                                                      |
| 14:00          | 24 scheduled, 0 capped                                                                                                      |
| 23:30          | Preview shifts to 08:00 the following morning. Both previous slots are still within 24 hours, so 0 scheduled and 24 capped. |

Switch to Zone to show how the selection narrows. No messages leave the application. For the exact 24-hour boundary and out-of-order cases see [campaign tests](../apps/api/test/scheduling.test.ts).

## Finish or repeat

```sh
docker compose -p bymap-rehearsal-01 exec -T api node apps/api/dist/scripts/seed.js --validate
docker compose -p bymap-rehearsal-01 down
```

Normal validation should still have no violations. Initial validation is intentionally stricter. The named volume retains the rehearsal. For an untouched replay use a new unused project name such as `bymap-rehearsal-02` after stopping the first. No volume deletion is necessary. The browser [interview regression](../apps/web/tests/insights.spec.ts) also exercises the same workflow in an automatically isolated database.
