# ByMap visual direction

Reference [ByMap’s English homepage](https://bymap.tn/en/), reviewed on 24 December 2026. Use the visual language for an original staff application. Keep the public site and real ByMap services separate from the local demo. Do not copy its source, remote-load its assets, or assume permission to use a logo. A text wordmark is sufficient. Cite the source and licenses for any fonts and icons actually used.

## Visual tokens

These values were observed on the live public page.

| Purpose | Value |
| --- | --- |
| Page canvas | #F4F5FA |
| Heading and main text | #1B1B2A |
| Secondary text | #5B6072 |
| Primary action | #007A74 with white text |
| Primary button | 10px corner radius, weight 600 |
| Typeface | Montserrat with a Cairo-style fallback for Arabic and a system sans-serif fallback |
| Display weight | 800 on the public hero. Use at dashboard scale. |

Define the palette, type, spacing, focus rings, corners and semantic statuses as CSS variables in one place. Use white surfaces and quiet borders. Use a muted violet accent sparingly. Use distinct text labels for status and a clearly marked destructive action. Provide visible focus and adequate color contrast. A restrained dotted map pattern may appear on the login screen. Use original CSS or vector geometry and keep it out of the queue.

## Moderation workspace

- Start at login, then go directly to Reports. Use a compact header with role-aware navigation and sign out. No hero section, marketing copy, large decorative charts or unrelated metrics on the review page.
- Desktop proposal at 1440px wide. Use a single heading, three labeled filters, a dense table and a right detail panel around 380–440px wide. Show age, city, reason and status, with a clear selected row. Include pagination and a reset control. Avoid nesting cards inside cards.
- Reference the public post examples in the preview. Show a small location pin, city, timestamp, avatar initials, alias and the reported text. Render untrusted content as text. Use dir="auto" for mixed Arabic, French and English content. Include genuinely local synthetic examples from Sidi Bouzid, Tunis and Sousse.
- In the panel show the open count and only permitted actions. Selecting an action focuses the reason input. A final button should state the impact, for example “Remove post and close 5 reports”. Do not add a fourth confirmation click. Keep the reason after errors, disable duplicate submissions and offer a refresh on conflicts.
- At 390px wide, give the selected detail the full width and preserve filters and focus on return. Test long content, keyboard-only operation, loading, empty, error, expired session, forbidden, saving and stale states.
- Statistics should present daily and city totals, a readable handling-time measure and a text or table equivalent for charts. Audit history should expose who changed what, the reason and before/after values with no edit controls.
