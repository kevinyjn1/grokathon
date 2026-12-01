# Design

The Long Way should feel like a quiet dispatch tool: one typeface, one accent, and enough air that a driver can read a brief from the curb.

## Principles

**One job per surface.** The rider page is a conversation, then a trip card. The driver page is a board, one open brief, and an activity log. The landing page only chooses which of those you are.

**Hierarchy before decoration.** Size carries the meaning. On the driver board the brief is the largest type on the page. The clock sits with it. Route name, soundtrack, and buttons step down. Nothing else competes.

**An 8px space scale.** Spacing uses 8, 16, 24, 32, 48, and 64 pixels only (Tailwind `2`, `4`, `6`, `8`, `12`, `16`). Page padding is 16 on a phone and 32 from the `md` breakpoint. Sections inside a card are separated by 32. Related lines are 8 or 16 apart.

**Two weights, five sizes.** Geist at 400 and 600. No second family.

| Role | Size | Line | Weight | Use |
| --- | --- | --- | --- | --- |
| Caption | 14 | 20 | 600 for labels, 400 for meta | Status, activity, field labels |
| Body | 16 | 24 | 400 | Messages, legs, buttons |
| Title | 20 | 28 | 600 | Route, driver, fare, list titles |
| Headline | 32 | 40 | 600 | Rider route name |
| Brief | 40 | 1.15 | 600 | Driver brief and clock |

**One accent, then neutrals.** Michigan maize is the only hue. It marks the primary action, the route line, urgent rides, and the wordmark dot. Everything else is a neutral step. Urgent is maize, not a second alarm color: the word “Urgent” and a maize border are enough.

**Surface, not shadow.** Depth is a background step plus a 1px border. The border is `#6A6E7C`, 3.4:1 against the card, so a control edge stays visible. The open card adds one soft shadow so it sits above the board. Controls are 8px radius. Cards and the map are 12px.

**Targets you can hit.** Rider controls are at least 48px tall. Driver actions are 56px and share one row. Focus is a 2px ink ring, offset 2px, including the maize button where a maize ring would disappear.

**Motion only when state changes.** Color and the route line fade in 160ms. The map fades when `routeId` changes. There is no looping decoration. `prefers-reduced-motion` removes both.

**The map stays quiet.** A dark basemap, one maize line, a start dot and an end dot. No vignette, no numbered pins, no extra routes drawn at once. Place names live in the type next to the map, in leg order.

**Mobile rider, curb driver.** The rider layout is a single column: trip card, then the thread, with the composer stuck to the bottom. The driver layout puts the open brief in the middle from the large breakpoint up, with the queue and the activity log in sticky side columns. On a phone the queue scrolls sideways and the brief stays first.

## Tokens

| Token | Value | Role |
| --- | --- | --- |
| canvas | `#101114` | Page |
| surface | `#181A20` | Cards |
| raised | `#21242C` | Inputs, rider bubbles, secondary buttons |
| raised hover | `#2A2E38` | Secondary hover. Same neutral family |
| line | `#6A6E7C` | Borders and input edges |
| ink | `#F3F0E8` | Primary text |
| muted | `#C8C4B8` | Secondary text |
| maize | `#FFCB05` | Accent |
| maize hover | `#E6B800` | Primary hover. Same hue, pressed |
| maize ink | `#1A1406` | Text on maize |

Checked pairs, WCAG AA (4.5:1 for text, 3:1 for large text and UI):

| Pair | Contrast |
| --- | --- |
| Ink on canvas | 16.6:1 |
| Ink on surface | 15.3:1 |
| Ink on raised | 13.6:1 |
| Muted on surface | 10.0:1 |
| Muted on canvas | 10.8:1 |
| Muted on raised | 8.9:1 |
| Maize ink on maize | 12.0:1 |
| Maize ink on maize hover | 9.8:1 |
| Maize on canvas | 12.4:1 |
| Maize on surface | 11.4:1 |
| Line on surface | 3.4:1 |

Muted text is used at 14px and up. Maize is used for short labels, the route line, and the primary button, never for a paragraph.

## Components

`Button` and `ButtonLink` are the only controls. Primary is maize. Secondary is a raised neutral with a border. Both share the same height, radius, and type.

`StatusPill` is a word plus an 8px dot. The dot is maize while the ride is live and muted when it is done.

`RideMap` takes a `routeId` and looks the line up in the catalog. The rider card and the driver brief both use it, so a shorten on one is the same line on the other.

`RoutePreview` is a fullscreen modal on the same dark canvas. The route name is a title, the current leg is a headline, and the progress bar is maize. Close, play, and the 3D toggle are the same buttons as the rest of the app. The fly-through is the one continuous motion, and it runs only while the modal is open. Reduced motion starts it paused. Without a Google Maps key the modal glides along the existing route line instead of Street View.

`Wordmark` is the name and an 8px maize dot. It links home.

The activity log is a list of sentences and times. It does not render webhook JSON. The payload is stored; the board shows that the webhook was logged or delivered.
