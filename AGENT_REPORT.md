# T1 Street glide — agent report

## What changed

The preview now glides along the five approved road polylines in `data/routes.json`. Old catalog sketches (Diag / Union paths) are not used in `/preview`.

Exported reusable `<RouteGlide routeId>` from `components/glide/route-glide.tsx`. `/preview?route=<id>&autoplay=1` stays. `/preview?fallback=1` forces the 2D map.

Photorealistic Map3D flyover is the default when the Maps key and Map Tiles work. Camera heading follows the next segment. Tilt stays in 60–67°. Range stays in 300–500 m. A gold 3D route line draws on the road. The glide pauses at each sight and cross-fades into Street View when panorama metadata is OK. Play, pause, scrub, and 1×/2× work. If 3D fails, a Leaflet map keeps a moving gold dot.

Rider and driver “Play the drive” open `<RouteGlide>` with the scenic `routeId` from `routes.json`.

Skills installed: `better-ui`, `animate`, `ste` under `.cursor/skills` and `.agents/skills`.

Dev server used for checks: port **4731**, `DATABASE_PATH=/tmp/lw-t1-glide/rides.db`.

## Screenshots

Base folder: `screenshots/t1-glide/`

### Per route (mobile 390×844)

| Route | Start | Mid | Sight | Street View |
|---|---|---|---|---|
| The River Road | `huron-river-drive/01-start.png` | `huron-river-drive/02-mid.png` | `huron-river-drive/03-sight.png` | `huron-river-drive/04-street.png` |
| Arb & River | `arb-and-river/01-start.png` | `arb-and-river/02-mid.png` | `arb-and-river/03-sight.png` | `arb-and-river/04-street.png` |
| Main Street Lights | `main-street-lights/01-start.png` | `main-street-lights/02-mid.png` | `main-street-lights/03-sight.png` | `main-street-lights/04-street.png` |
| Hill Street Historic | `washtenaw-hill-burns-park/01-start.png` | `washtenaw-hill-burns-park/02-mid.png` | `washtenaw-hill-burns-park/03-sight.png` | `washtenaw-hill-burns-park/04-street.png` |
| Geddes & Dixboro Loop | `geddes-dixboro/01-start.png` | `geddes-dixboro/02-mid.png` | `geddes-dixboro/03-sight.png` | `geddes-dixboro/04-street.png` |

### Other evidence

- 2D fallback: `screenshots/t1-glide/fallback-2d.png`
- Desktop mid (River Road): `screenshots/t1-glide/desktop-huron-mid.png`
- ~3 s glide clip: `screenshots/t1-glide/clips/huron-glide.webm`
- Static Street View API stills (metadata OK): `*/04-street-api.jpg`

### Visual check notes

- River Road mid/sight frames show the gold line on **Huron River Dr** with photorealistic 3D tiles.
- Arb mid shows the line on **Geddes Ave**.
- Main Street mid shows the line on downtown Main.
- Hill Street mid shows the turn near Burns Park / Baldwin.
- Geddes & Dixboro mid shows Gallup / Huron Pkwy / Geddes.
- Street frames show real roadside photos under the “Street level” control.
- Fallback frame shows the Leaflet gold line and moving marker with the failure note.

## What is not done / limits

- Interactive Street View WebGL often paints blank under headless Playwright. The UI keeps a Street View Static image under the live panorama; real Chrome should show the live panorama when status is OK.
- Some mid frames need several seconds after scrub for Map3D tiles to settle. Slow networks can flash grey before tiles arrive.
- Full night-theme restyle of preview chrome is still the shared app theme (T2/T3). Preview uses existing canvas tokens.
- No push and no merge, per instructions.

## How to verify

```bash
PORT=4731 DATABASE_PATH=/tmp/lw-t1-glide/rides.db npm run dev
# open http://127.0.0.1:4731/preview?route=huron-river-drive
# optional: &autoplay=1   or   &fallback=1
```
