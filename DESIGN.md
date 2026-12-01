# Design

The Long Way should feel like a dusk drive through Ann Arbor: one warm light, a lot of night, and type you can read from the curb or from the back seat.

## Principles

**South Main after dark, then a lamp-white day.** The dark theme is taken from a night on South Main: night base, asphalt panels, string-light gold, a festive red only for urgent, and a signal green only for done. Those hues are tuned so text and borders clear WCAG AA; the red and green are lighter on asphalt than the raw footage, because the footage colors fail contrast on `#383838`. Light mode is a lamp-white page with the same gold button. Gold used as text on white is darkened to `#6E5200`. A gear in the header opens Appearance: Light, Dark, or System. The choice is stored in `localStorage` under `long-way-theme` and applied by a blocking script before first paint. System follows `prefers-color-scheme`. The landing hero is always the night street — a canopy of bulbs, globe lamps, and glowing storefronts — so the promise stays on the dark stage in either theme.

**The landing sells the ride.** Judges score a business, not a menu. The front door is a full-bleed dusk scene (a Street View still of Nichols Arboretum when `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is set, otherwise a painted sky, tree line, and road). The promise is one line: “Take the long way home.” Under it, three steps show Grok as the office manager, then the three fares, the scenic roads, and the safety rule.

**One job per surface.** The rider page is a conversation with a concierge, then an immersive ride card. The driver page is a board and one open brief. Ops is the office log: every webhook out and the callback that followed. None of these surfaces do each other’s job.

**Hierarchy before decoration.** On the driver board the brief is the largest type on the page. The clock sits beside it, smaller. On the rider card the route name is display type, the map is the picture, and “Preview your route” is the amber button. On ops, the workflow name and the payload sentence come before the status code.

**An 8px space scale.** Spacing uses 8, 16, 24, 32, 48, and 64 pixels only (Tailwind `2`, `4`, `6`, `8`, `12`, `16`). Page padding is 16 on a phone and 32 from `md`. Related lines are 8 or 16 apart. Sections inside a card are 32 apart.

**Two families, one scale.** Instrument Serif for headlines, route names, the brief, and the promise. Geist at 400 and 600 for everything you operate.

| Role | Size | Line | Face | Use |
| --- | --- | --- | --- | --- |
| Caption | 14 | 20 | Geist 600 for labels, 400 for meta | Status, activity, field labels |
| Body | 16 | 24 | Geist 400 | Messages, legs, buttons |
| Title | 20 | 28 | Geist 600 | Driver, fare, pickup, list titles |
| Headline | 32 | 40 | Instrument Serif | Section titles, preview leg |
| Brief | 40 | 1.15 | Instrument Serif | Driver brief |
| Display | 56 | 1.05 | Instrument Serif | Hero promise, route name, prices |

**Radii in two steps.** Controls and chips are 8px. Cards, the map, and bubbles are 16px.

**Surface, then a glow.** Depth is a background step plus a 1px border. The border is `#8B97AD`, 5.9:1 against the card, so a control edge stays visible. The open card adds one soft shadow. Amber glow is reserved for the primary button, the route line, and the wordmark dot.

**Targets you can hit.** Rider controls, chips, and header links are at least 48px tall. Driver actions are 56px, full width of their cell, and share one row. Focus is a 2px ink ring, offset 2px.

**Motion only when state changes.** Color and bubbles ease in 200ms. The route line draws once when the map mounts. A progress dot travels the line. The rider’s own message appears immediately, and the thread scrolls to it. A reply that is still out after 200ms shows “Grok is thinking…” with the seconds since the message. Loading is a skeleton the size of the card, not a spinner. Focus returns to the composer when Grok has answered, and to the preview button when the preview closes. `prefers-reduced-motion` removes the draw, the dot, the lane, the skeleton pulse, and smooth scrolling.

**The map stays a drive.** A dark basemap, one glowing amber line, a start dot, an end dot, and one moving dot. Place names live in the type next to the map.

**Waiting is a state, not a spinner.** After the rider sends a message and Grok has not replied, the thread says “Grok is thinking…” with the seconds since the message. A filed ride with no plan says “Waiting on Grok dispatch” on the rider card, the driver board, and ops. The composer is disabled while Grok is thinking, so a second message cannot talk over the first.

**Mobile rider, curb driver.** The rider layout is one column: status, ride card, thread, composer stuck to the bottom. The driver layout puts the open brief first on a phone and in the middle from the large breakpoint, with the queue and the activity log beside it. Urgent cards use a 2px red border and the word “Urgent”.

## Tokens

Dark theme. Canvas is the night. Raised controls are asphalt. Gold `#FFD447` is the string-light accent and the button fill in both themes, with `#1A1406` on it (12.9:1).

| Token | Dark | Light | Role |
| --- | --- | --- | --- |
| canvas | `#121212` | `#F4F4F9` | Page |
| surface | `#242424` | `#FFFFFF` | Cards |
| raised | `#383838` | `#E6E6EE` | Inputs, bubbles, asphalt |
| raised hover | `#454545` | `#D9D9E3` | Secondary hover |
| line | `#B0B0B0` | `#6E6E78` | Borders |
| ink | `#F6F3EA` | `#1A1A1A` | Primary text |
| muted | `#D2CDC2` | `#45454F` | Secondary text |
| maize | `#FFD447` | `#6E5200` | Accent text and the route line |
| gold | `#FFD447` | `#FFD447` | Primary button |
| gold ink | `#1A1406` | `#1A1406` | Text on the button |
| urgent | `#FF7A68` | `#C41E1E` | Urgent label and border only |
| success | `#5DCA8A` | `#16693A` | Done |

Checked pairs, WCAG AA (4.5:1 for text, 3:1 for edges). The tightest dark pair is urgent on asphalt, 4.6:1. The tightest light pair is urgent `#C41E1E` on raised, 4.8:1. Gold ink on gold is 12.9:1, and on the pressed gold `#E6BE2E` is 10.3:1. Muted text is 14px and up. Gold text is a short label, never a paragraph. Urgent is a word and a border, never a fill behind a sentence. Maps use a dark tile set in dark mode and a light gray set in light mode. The route line uses the maize token, so it stays visible on both.

`SettingsButton` is the gear. It is in the header of the landing page, the rider, the driver board, and ops.

## Components

`Button`, `ButtonLink`, and `TextLink` are the controls. Primary is maize with a soft glow. Secondary is a raised neutral with a border. Text links are for chrome (Drive, Grok, Demo ride) so the header does not become a row of competing buttons. Header links are still 48px tall.

`StatusTimeline` is the five steps: Talking, Filed, Assigned, On the way, Done. The current step and the ones behind it are amber. The rest are the border color.

`StatusPill` is the same word plus an 8px dot, used on the driver card where the timeline would compete with the brief.

`RideMap` takes a `routeId` and looks the line up in the catalog. The rider card and the driver brief both use it, so a shorten on one is the same line on the other. The rider map is taller.

`AlbumArt` is a generated gradient for Soft Landing, Still Water, and Window Down. `DriverAvatar` is a monogram, not a photograph.

`RoutePreview` is a fullscreen modal on the same night canvas. The route name and the current leg are display type. Close, play, and the 3D toggle are the same buttons as the rest of the app. Without a Google Maps key the modal glides along the route line and says “Add a Google Maps key for street view.”

`Wordmark` is the name in display type and an 8px amber dot. It links home.

The driver activity list is sentences and times. The ops page is the place that shows workflow, delivery status, whether the webhook was signed, and the Grok callback that followed, with the latency between them.
