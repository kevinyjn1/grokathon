# Lumen

Scenic rides in Ann Arbor, with Grok in the passenger seat. People book a mood and a little about who they are. Grok picks the road, a playlist, and a narration script. A staff driver takes the wheel. During the ride the script is tied to real landmarks and can be spoken with the browser's speech API.

Two rides are set up for a demo:

- **Campus tour for Ross** — a prospective student aiming at the Ross School of Business.
- **Date night on Main** — South Main Street holiday lights.

## Run locally

Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:4721](http://127.0.0.1:4721) for the customer app and [http://127.0.0.1:4721/driver](http://127.0.0.1:4721/driver) for dispatch.

In development the database is `/tmp/lumen-rides/lumen.db` (outside the project, so saving a ride does not restart the dev server). In production it is `data/lumen.db`. Set `LUMEN_DB_PATH` to choose another file. Delete the file to reseed.

## Environment

Copy `.env.example` if you want to override the defaults. The app runs with no env file.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4721` | Dev and production port |
| `AGENT_API_KEY` | `lumen-demo-key` | Shared secret. Send `X-Agent-Key` or `Authorization: Bearer` |
| `GROK_WEBHOOK_URL_BOOKING` | unset | Workflow 1. New booking, including mood and profile |
| `GROK_WEBHOOK_URL_RIDE_EVENT` | unset | Workflow 2. Ride started, completed, cancelled, or driver issue |
| `GROK_DEMO_AGENT` | unset | `true` always runs the in-process stand-in. `false` never does. Unset runs it only when that webhook URL is empty |

When a webhook URL is empty, the payload is still written to the driver activity feed. A fallback tour plan (route, playlist, narration, rider brief) is stored immediately so the demo works before any bot answers. If the demo agent is on, it then calls the same plan logic, assigns a driver, and messages the rider. Point the webhook at a real Grok bot and set `GROK_DEMO_AGENT=false` so the two don't both write the plan.

`POST /api/rides` accepts `X-Skip-Demo-Agent: true` when you want to play the agent yourself with curl.

## Deploy

One command, from a machine with Docker:

```bash
docker build -t lumen . && docker run --rm -p 4721:4721 -e AGENT_API_KEY=lumen-demo-key lumen
```

The image is Node 22. SQLite lives in the container unless you mount a volume at `/app/data`.

On Railway, Fly, or Render, use the Dockerfile (or `npm run build && npm start`), set `AGENT_API_KEY`, and set the two webhook URLs when a Grok bot is ready. The server listens on `PORT` (4721 if unset).

## Architecture

```mermaid
flowchart LR
  customer[Customer app]
  driver[Driver dispatch]
  cabin[In-car guide]
  api[Next.js API]
  db[(SQLite)]
  wh1[Grok webhook booking]
  wh2[Grok webhook ride events]

  customer -->|mood, profile, book| api
  driver -->|assign, start, complete| api
  cabin -->|play narration, advance stop| api
  api --> db
  api -->|booking.requested| wh1
  api -->|ride.started / completed / cancelled / driver_issue| wh2
  wh1 -->|POST /api/rides/:id/plan| api
  wh1 -->|assign, message| api
  wh2 -->|narration, follow-up, payout, reassign| api
  api --> feed[Activity feed on the driver board]
```

Mood chooses the road: sad leads to Huron River Drive, anxious to the Geddes countryside, celebrating or date night to the South Main holiday lights, and curious students or visitors to the campus tour. A local who is just curious gets the river parks. Sending a `routeId` to the plan endpoint locks that road.

Narration is a list of stops with coordinates. Landmark markers sit on OpenStreetMap tiles, darkened in the page so the route can glow, with no tile API key. The in-car view at `/ride/:id/cabin` is a landscape layout: large map, the current stop in big type, play and next, and a small overview map.

## API for the agent

Base URL is the app origin. Authenticated calls send `X-Agent-Key: lumen-demo-key`.

Customer booking and the status page are public. Ride ids are unguessable. Dispatch routes under `/api/dispatch` are open for the demo; a production employee app would add its own login.

### `GET /api/health`

No auth.

### `GET /api/routes`

No auth. Scenic and fastest polylines, miles, and driver cues.

### `POST /api/rides`

No auth. Creates a request and fires workflow 1.

```json
{
  "customerName": "Avery Shah",
  "phone": "734-555-0148",
  "email": "avery@example.com",
  "pickupAddress": "Michigan Union, 530 S State St, Ann Arbor",
  "routeId": "campus-tour",
  "scheduledAt": "2026-12-06T15:00",
  "partySize": 2,
  "vibe": "Just because",
  "mood": "curious",
  "persona": "prospective",
  "personaDetail": "Business, Ross",
  "interests": "Ross, campus life",
  "notes": "First visit"
}
```

`scheduledAt` without a timezone is Ann Arbor wall time. `mood` is `sad`, `anxious`, `celebrating`, `date_night`, or `curious`. `persona` is `prospective`, `current`, `local`, or `tourist`. Phone or email is required.

The response ride includes `playlist`, `narration`, `riderBrief`, and `followUps` from the fallback plan.

### `GET /api/rides?status=new`

Agent key. `new` is an alias for `requested`. Omit `status` for every ride.

### `GET /api/rides/:id`

No auth. Ride, driver, messages, playlist, narration, and brief.

### `POST /api/rides/:id/plan`

Agent key. Workflow 1 writes the tour. Any field you omit is filled by the fallback planner. A `routeId` locks that route.

```json
{
  "routeId": "campus-tour",
  "playlist": {
    "name": "Campus Walk",
    "note": "State Street, walking speed.",
    "tracks": [{ "title": "Float On", "artist": "Modest Mouse", "href": "https://open.spotify.com/search/Float%20On%20Modest%20Mouse" }]
  },
  "narration": [
    { "waypointId": "ross", "text": "On your right is Ross. The winter garden is the room to remember." }
  ],
  "riderBrief": {
    "mood": "Curious",
    "persona": "Prospective UMich student",
    "headline": "Avery is visiting with Ross in mind.",
    "interests": ["Business, Ross"],
    "talkingPoints": ["Don't rush Tappan."]
  }
}
```

`waypointId` should match a known landmark when you can: `ross`, `union`, `diag`, `hatcher`, `shapiro`, `law-quad`, `stadium`, `nickels`, `michigan-theater`, `zingermans`, `kerrytown`, `main-street`, `duderstadt`, `burton`, `hill`, `argo`, `huron`. Unknown ids are kept and need `lat`, `lng`, and `title`.

### `POST /api/rides/:id/assign`

Agent key.

```json
{ "driverId": "maya", "pickupTime": "2026-12-06T15:00", "note": "Volvo fits two. Ross is the stop." }
```

Drivers: `maya`, `jordan`, `priya`.

### `POST /api/rides/:id/status`

Agent key.

```json
{ "status": "en_route", "reason": "optional" }
```

Statuses: `requested`, `confirmed`, `en_route`, `completed`, `cancelled`, `needs_reassignment`.

`en_route` fires `ride.started`. `completed` fires `ride.completed`. `cancelled` fires `ride.cancelled`. `needs_reassignment` fires `ride.driver_issue`.

### `POST /api/rides/:id/message`

Agent key. `{ "body": "..." }` shows on the rider's status page. `message` is accepted as an alias for `body`.

### `POST /api/rides/:id/narration`

No auth. `{ "index": 2 }` moves the live stop. The rider page, the in-car view, and the driver board all read it.

### `POST /api/rides/:id/payout`

Agent key. Omit `amountCents` to post 70% of the fare. A second call returns 409.

```json
{ "amountCents": 6720, "note": "Campus tour" }
```

### `POST /api/rides/:id/review`

No auth, after the ride is completed.

```json
{ "rating": 5, "comment": "Ross was the right stop." }
```

### `GET /api/drivers` and `GET /api/activity`

Agent key.

### `GET /api/dispatch/board`

No auth. Rides, drivers (with payouts), and the activity feed.

### Dispatch mutations

No auth. Same bodies as the agent routes, recorded as the driver.

- `POST /api/dispatch/rides/:id/assign`
- `POST /api/dispatch/rides/:id/status` — starting a ride also texts "On my way"
- `POST /api/dispatch/rides/:id/message`

## What the two workflows do

**Workflow 1, `booking.requested`.** The payload includes the ride (mood, persona, detail, interests, and the fallback plan) and the driver roster with seat counts and how many rides each person already has. Grok should `POST /plan` if it wants different words, then `POST /assign` and `POST /message`. The stand-in picks the car that fits the party and has the lightest board, writes the plan, confirms the rider, and names the playlist.

**Workflow 2, ride events.**

- `ride.started` — tell the rider the guide is live and which stop is first.
- `ride.completed` — thank-you, review ask, a short list of places to check out, and a 70% payout.
- `ride.cancelled` — an apology, no charge.
- `ride.driver_issue` — assign a different driver and explain the swap, or cancel if nobody else is free.

Actions from Grok do not schedule another demo-agent pass, so a bot that calls the API does not loop.

## Routes

Geometry is precomputed from OpenStreetMap ways and the public OSRM driving service, and committed in `data/geometry.json`. Rebuild it with `python3 scripts/build_geometry.py` only if those caches and the network are available. The running app does not call them. The campus tour was added on top of that file from the same sources.

| Id | Ride | Time | Price |
| --- | --- | --- | --- |
| `south-main-lights` | South Main Street Holiday Lights | 50 min | $55 |
| `campus-tour` | Campus Tour, Kerrytown to North Campus | 80 min | $96 |
| `huron-river` | Huron River Drive to Dexter | 85 min | $98 |
| `gallup-argo` | Argo, Gallup, and Parker Mill | 80 min | $84 |
| `geddes-countryside` | Geddes Road countryside | 90 min | $105 |
| `arb-barton` | The Arb and Barton Hills | 75 min | $86 |

Holiday loops are priced $45–65. Signature rides, about 75–90 minutes, are $75–110. Price is per car.
