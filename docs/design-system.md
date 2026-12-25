# ByMap staff interface

## Reference and intent

The [public ByMap site](https://bymap.tn/en/) and ByMap-UI.md informed the teal and violet text treatment, compact city pins, teal rounded buttons, light canvas and typography. The text wordmark uses no official logo. The persistent navigation, split queue, row selection, status treatments, preview illustration and adaptive drawer are original staff interface choices. Keep the queue focused on the report and its context.

## Tokens

Use CSS custom properties from apps/web/src/styles/_tokens.scss. Component styles own layout. Shared native controls and tables live in _controls.scss. Loading indicators live in _loading.scss.

| Token | Value or intent |
| --- | --- |
| --primary / --hover / --active | #007A74 / #005F5B / #E2F5F2 |
| --background / --surface / --border | #F4F5FA / #FFFFFF / #DFE2EA |
| --text / --secondary / --accent | #1B1B2A / #5B6072 / #69569A |
| --success / --warning / --danger / --info | #146542 / #874E05 / #AE2435 / #255796 |
| --pending / --neutral / --disabled | #875208 / secondary / #64697A |
| --focus | 3px violet outline |
| --space-N | 4px × N, with N in 1, 2, 3, 4, 5, 6, 8, 10, 12, 16 |
| --sm / --radius / --lg / --xl / --pill | 6, 10, 16, 22 and 999 px |
| Elevation | flat, subtle, elevated, overlay |
| Motion | fast 150 ms, standard 200 ms, drawer 240 ms |

At a 16px root size, display is 32px, page title 28px (24px mobile), section 20px, card 16px, body and buttons 14px, labels and tables 13px, metadata 12px. Use 500 for reading, 600 for controls and 700–800 for emphasis. Use numeric table cells for tabular figures.

[Montserrat](https://fontsource.org/fonts/montserrat) and [Cairo](https://fontsource.org/fonts/cairo) variable faces are bundled locally under the SIL Open Font License 1.1. Import individual [Lucide icons](https://lucide.dev/license) under the ISC and MIT licenses. Treat decorative icons as hidden from assistive technology.

## Layout and access

The standalone Shell accepts active, permissions, optional account and extra navigation items. Handle navigate and logout in the parent. No account renders by default. Role filtering is visual only. The API remains responsible for authorization. Mount future authenticated content in the outlet and keep login outside the shell.

At 1440px and above use the wide split view with a maximum content width of 1600px. Desktop (1200–1439px) keeps 32px padding. Small laptops (1024–1199px) use 20px. The 248px sidebar collapses to 76px and only the collapsed preference persists. The header stays at 68px. Tablets (768–1023px) use an overlay drawer. Below 900px the selected post replaces the list and Back restores focus. Below 768px use 16px padding and touch-sized controls. Narrow queue containers use stacked table rows.

Use the skip link, visible focus, labelled buttons, and native controls. The modal dialog isolates background focus, locks scrolling, closes on Escape or selection and restores trigger focus. Include text for every status, associate validation help with aria-describedby and expose aria-invalid. Use dir="auto" and an appropriate lang on posts. Keep reduced-motion overrides. Verify real keyboard and assistive technology behavior as features are introduced.

## Components

Import Button from shared/ui/button and Badge, Card, Heading, Alert and Empty from shared/ui/display. Heading projects page actions, Card accepts panel content and Empty projects an icon and optional action. Buttons accept small, medium and large sizes, primary, secondary, outline, ghost and danger variants, native submit or button type, loading and disabled inputs. Use iconLabel for icon-only controls.

```html
<ui-heading heading="Reports"><button uiButton variant="outline">Refresh</button></ui-heading>
<ui-card><ui-badge tone="pending">Open</ui-badge></ui-card>
<label>City <input class="control" [formControl]="city" /></label>
<ui-alert tone="warning">Warning · Review pending</ui-alert>
<ui-empty heading="No results" description="Try another city." />
<button uiButton type="submit" [loading]="saving()">Save</button>
```

Use .control on inputs, textareas and selects. Wrap semantic tables with .table-scroll and use .selected and .numeric where appropriate. Give .spinner and .skeleton a parent with role="status" and a short loading announcement.

## Preview and testing

With dependencies installed, run `npm run preview` from the repository root. Open http://localhost:4300/ui-preview. Switch Preview as to inspect role visibility, try the filters, select report 1039 for Arabic and open UI library. The statistics, history and campaign items show component states only. Angular replaces app.routes.ts only during development. Production builds have no preview import and nginx rejects the path.

Run `npm run test:web` with Google Chrome installed. To use Playwright Chromium instead, install it with `npx playwright install chromium` and set BROWSER_CHANNEL to chromium. Playwright starts a dedicated server on port 4313. The browser fixtures require a writable MongoDB replica set.

### Accessibility checks

The representative keyboard and layout test covers widths from 320 to 1920 pixels. Automated axe checks with WCAG 2.0 and 2.1 A and AA tags found no violations in the sampled login, queue, decision, account, statistics, audit, campaign and mobile navigation states in Chrome, Firefox and WebKit. This sample does not establish WCAG conformance or cover physical devices, Safari or assistive technologies.

## Statistics and history

The protected workspace hosts the existing shell and a child router outlet. Permission-aware navigation highlights the active route and keeps sidebar preferences across feature changes. The lazy pages reuse the heading, button, badge, card, skeleton, alert and empty patterns. ReadState cancels previous subscriptions and removes stale data on refresh or failure.

Statistics uses native SVG without animation and fluid horizontal bar pairs. Dashed violet marks arrivals and solid teal marks closures. The daily disclosure and city table expose numeric equivalents without hover. Container queries adapt to sidebar width. On narrow screens KPIs stack and audit rows become compact records. A native modal drawer supports keyboard inspection, wrapping bidirectional text and explicit change arrows.
