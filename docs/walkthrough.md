# Visual walkthrough

[Reproduce the demo](demo.md) · [Return to overview](../README.md)

These Playwright captures show the production Angular application through nginx, backed by a separate seeded MongoDB replica set. The account identity is hidden. Dates and averages reflect the capture session. Desktop views are 1440 × 960 and mobile views are 390 × 844 CSS pixels.

## Staff sign-in

Start with an empty form. The two local roles use separate accounts.

![Staff sign-in](screenshots/01-login.png)

## Oldest first

Status, reason and city narrow the queue without changing its order.

![Oldest first](screenshots/02-queue.png)

## Review a post

Five residents flagged one offer in Sousse. The selected report shows the author and the permitted decisions.

![Review a post](screenshots/03-report.png)

## Record the justification

The moderator sees the number of affected reports before confirming.

![Record the justification](screenshots/04-decision.png)

## One decision, five closures

The success message confirms the group closure. The next open report is ready for review.

![One decision, five closures](screenshots/05-closure.png)

## Measure the change

The window includes the seed days and the live decision. Arrivals remain at 150 and closures rise to 95.

![Measure the change](screenshots/06-statistics.png)

## Find the decision

The administrator filters the event stream to moderation.

![Find the decision](screenshots/07-audit.png)

## Compare the snapshots

The reason, post status, open count and version explain the removal.

![Compare the snapshots](screenshots/08-comparison.png)

## Check the requested time

The schedule preview moves a 23:30 request to 08:00 the following day.

![Check the requested time](screenshots/09-campaign.png)

## Inspect a plan

This earlier morning plan shows the scheduled Tunis audience. It creates reservations without delivery.

![Inspect a plan](screenshots/10-simulation.png)

## Mobile views

| Moderation queue                                           | Statistics after the removal                                              |
| ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Open reports on mobile](screenshots/11-mobile-queue.png) | ![Mobile totals and activity chart](screenshots/12-mobile-statistics.png) |
