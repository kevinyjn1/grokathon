# T2 Rider report

Branch: `lw/t2-rider`  
Worktree: `/Users/kevinna/grokathon/wt-t2-rider`  
Dev server: `PORT=4732` · `DATABASE_PATH=/tmp/lw-t2-rider/rides.db`

## What changed

1. Fixed map white flicker. Leaflet map mounts once. Dark tiles stay. Overlay layers update in place. Container background is `#0E0F12`.
2. Replaced Instrument Serif with Inter Tight. Display and body use the same sans stack.
3. Forced ride and drive screens onto the night stage so they match the home look.
4. Loaded the five approved routes into `data/routes.json`. Live map draws densified road polylines only.
5. Winning moment: **More nature** drops Barton Pond / bluff pins with ding + motion, redraws the gold line onto **The River Road**, and Grok says one calm line.
6. Welcome-back memory line uses STE copy. Midnight Madness (Fri Dec 4, 5 PM–midnight ET) falls Main Street Lights back to the river road.
7. Postcard is one photo, route title, one line, thin gold rule. Route preview uses approved roads. **Play the drive** is a clean slot until T1 `<RouteGlide>` lands.
8. Installed skills: better-ui, animate, ste (under `.agents/skills`).

## Screenshots

| Shot | Path |
|---|---|
| R1 new | `shots/r1-home-new.png` |
| R1 returning | `shots/r1-home-returning-attempt.png` / `shots/r6-settings-light.png` (greeting) |
| R2 Ross / Hill Street | `shots/r2-ross-hill-street.png` |
| R2 five routes | `shots/r2-five-routes-section.png` · `shots/home-five-routes.png` |
| R3 before More nature | `shots/r3-before-more-nature.png` |
| R3 after More nature | `shots/r3-after-more-nature.png` |
| Map stable samples | `shots/map-stable-1.png` · `shots/map-stable-2.png` · `shots/map-stable-3.png` |
| R5 postcard | `shots/r5-postcard.png` |
| R6 dark / light | `shots/r6-settings-dark.png` · `shots/r6-settings-light.png` |
| Drive dark | `shots/drive-dark.png` |
| Desktop | `shots/desktop-r1.png` · `shots/desktop-home.png` |
| Pin ding + redraw clip | `shots/pin-ding-redraw.webm` |

## Section 8 checklist (Tesla brief)

### Global
- [x] Night near-black bg / surface
- [x] One gold-filled primary per screen (in-ride has none until arrival)
- [x] Body ~17 px / 400
- [x] No Thin/Light, no italic UI, no emoji
- [x] No drop shadows / neon / AI sparkles
- [x] 16 px gutters; CTA clear of home indicator
- [x] ≥ 44×44 targets; press states on buttons
- [x] Gold for accent / scenic only; body is text color
- [x] Gold buttons use dark label
- [x] Contrast held on night surfaces
- [x] Reduce Motion: pin scale off in CSS media query

### Rider home
- [x] Map hero on `/ride?new=1`
- [x] Headline Where to? / Welcome back memory
- [x] One input, ≤ 4 chips, Plan a ride
- [x] Known places do not re-ask empty destination loops

### Concierge / ride
- [x] Gold line on approved roads (Hill Street, Arb & River, River Road)
- [x] Human route names + honest +N min
- [x] STE Grok lines; More nature calm line
- [x] Pin ding with sound; no loop
- [x] Start this ride primary when plan is ready

### Postcard
- [x] One photo, one title, one sentence, thin gold rule

### Motion
- [x] Pin ding staggered ~120 ms, ≤ 3 pins
- [x] Route draw once on line change
- [x] No decorative motion on typing

## Not done / blocked

- Full Street View / 3D glide (`<RouteGlide>`) waits on T1. Rider shows **Play the drive** as approved-route preview slot.
- Driver console Tesla pass is T3-owned; only dark stage + approved polyline wiring touched here.
- Live Midnight Madness UI needs Fri Dec 4 5 PM–midnight ET (logic is in `lib/tonight.ts`).
- E2E suite still defaults to port 4721 in `playwright.config.ts`; T2 verified on 4732 with `scripts/capture-t2.mjs` and a one-off capture script.

## Verify

```bash
cd /Users/kevinna/grokathon/wt-t2-rider
DATABASE_PATH=/tmp/lw-t2-rider/rides.db PORT=4732 npm run dev
npm run test:unit
```
