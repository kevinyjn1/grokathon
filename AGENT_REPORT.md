# T3 Agent Report — Driver console + Tesla Robotaxi

## What changed

This task adds the employee driver console and the Tesla Robotaxi future layer on branch `lw/t3-robotaxi`.

New surfaces:

- `/driver` — queue (D1), in-ride glance (D2), Take it card (D3), ride complete (D4)
- `/robotaxi` — fleet console and in-car co-pilot (X1–X3)
- `Switch to Robotaxi` toggle on the driver header

Behavior:

- Driver actions call the existing `GET /api/rides` and `PATCH` ride actions (`accept`, `start`, `accept-change`, `shorten`, `complete`).
- Route lines come from the five approved polylines in `data/routes.json` through `lib/fleet-sim.ts`.
- Robotaxi mode shows three simulated Model Y cars on The River Road, Arb & River, and Main Street Lights.
- Selecting a car opens the co-pilot. A plan change starts a 3 second countdown, then the car takes the new way with no tap.
- After auto-take, the rider-facing line is: “Your Robotaxi is taking Huron River Drive.”

Copy and motion follow the Tesla brief for the driver glance: one gold CTA, verb + street, 150 ms card fade, no bounce.

## Screenshots

All paths are under `/Users/kevinna/grokathon/wt-t3-robotaxi/shots/t3/`.

| Screen | Path |
| --- | --- |
| D1 Queue (390×844) | `shots/t3/D1-queue-390.png` |
| D1 Queue (1440×900) | `shots/t3/D1-queue-1440.png` |
| D2 In-ride | `shots/t3/D2-in-ride-390.png` |
| D3 Take this way | `shots/t3/D3-take-this-way-390.png` |
| D2 After Take it | `shots/t3/D2-after-take-390.png` |
| D4 Ride complete | `shots/t3/D4-complete-390.png` |
| X1 Robotaxi toggle / fleet | `shots/t3/X1-robotaxi-toggle-390.png` |
| X2 Fleet (mobile) | `shots/t3/X2-fleet-390.png` |
| X2 Fleet (desktop) | `shots/t3/X2-fleet-1440.png` |
| X3 Countdown | `shots/t3/X3-countdown-390.png` |
| X3 After auto-take | `shots/t3/X3-after-auto-take-390.png` |

## How to run

```bash
PORT=4733 LONG_WAY_DB_PATH=/tmp/lw-t3-robotaxi/rides.db DATABASE_PATH=/tmp/lw-t3-robotaxi/rides.db npm run dev
```

Open `http://127.0.0.1:4733/driver`.

## What is not done

- No PR opened or pushed (brief said open a PR; this run forbids push).
- Split-screen rider R3 + driver D3 shot was not captured in one frame; capture both apps side by side for the video.
- X3 does not embed T1 `<RouteGlide>` yet; the co-pilot uses the 2D road polyline map.
- Legacy `/drive` still serves the old `DriverBoard`. Product should point staff to `/driver`.
- Demo-reset API stays with T4. This UI works with the seeded SQLite board after a DB wipe.
- Light-theme driver shots were not required for the night-first driver surface; only dark captures are listed above.

## File ownership notes

Owned and edited:

- `app/driver/**`
- `app/robotaxi/**`
- `components/driver/**`
- `components/robotaxi/**`
- `lib/fleet-sim.ts`

Also kept for local demo: `data/routes.json` (five approved routes). T1 owns that file long-term.
