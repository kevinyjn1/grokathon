# The Long Way

Campus rides in Ann Arbor. A rider tells Grok how they feel and where they are going. Grok files the job, then assigns a driver, a route, and a soundtrack. The driver reads a short brief and can shorten the ride to the direct road.

## Run

Node.js 22 or newer.

```bash
npm install
npm run dev
```

[http://127.0.0.1:4721](http://127.0.0.1:4721) is the front door. [http://127.0.0.1:4721/ride](http://127.0.0.1:4721/ride) is the rider. [http://127.0.0.1:4721/drive](http://127.0.0.1:4721/drive) is the driver board. [http://127.0.0.1:4721/ops](http://127.0.0.1:4721/ops) is the Grok activity log: every webhook out, the delivery status, whether it was signed, and the callback that followed.

The dev database is `/tmp/long-way/rides.db`, outside the project so a save does not restart the dev server. Production uses `data/rides.db`. Set `LONG_WAY_DB_PATH` to choose another file. Delete the file and restart to reseed.

## Demo

Two rides are already filed:

1. **r_100** — “I'm sad, I need to go to North Campus,” 8 extra minutes, silence. Maya, the Arboretum route, Soft Landing, pickup at Ross at 6:22 PM, $14.
2. **r_200** — “I don't feel safe.” Urgent, so it sits at the top of the board. Jordan, Union Direct, no soundtrack.

Shorten **r_100** from the driver board. The rider map reads the same `plan.routeId` and switches to Fuller Direct. No Grok call.

A new ride starts at `/ride?new=1`. Grok asks for a destination, extra minutes (0, 8, or 15), and talk (`silence`, `if_they_start`, or `chat`), then files and dispatches.

## Status

`talking` → `filed` → `assigned` → `en_route` → `done`

`talk` is `silence`, `if_they_start`, or `chat`. `rideType` is `direct`, `scenic`, or `reset`. Reset is a scenic road plus a soundtrack. A direct ride has `extraMinutes` 0. An unsafe rider is `urgent: true`, `rideType: "direct"`, `extraMinutes: 0`, and no soundtrack.

## Environment

The app runs with no env file. Copy `.env.example` to override.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4721` | Dev and production port |
| `AGENT_API_KEY` | unset (callbacks rejected) | `X-Agent-Key` or `Authorization: Bearer` on Grok callbacks |
| `GROK_WEBHOOK_URL_INTAKE` | unset | Workflow 1. `intake.request` when the rider finishes who is riding |
| `GROK_WEBHOOK_URL_DISPATCH` | unset | Workflow 2. `dispatch.requested` when the rider confirms |
| `GROK_DEMO_AGENT` | unset | `true` always runs the fallback. `false` never does. Unset runs it only when that webhook URL is empty |
| `GROK_WEBHOOK_SECRET` | unset | When set, each outbound webhook is signed. See [ARCHITECTURE.md](ARCHITECTURE.md) |
| `GROK_WEBHOOK_SIGNATURE_HEADER` | `X-LongWay-Signature` | Header that carries `t=<unix>,v1=<hex>` |
| `PUBLIC_BASE_URL` | request origin, else `http://localhost:4721` | `callbackBaseUrl` in both webhook bodies, no trailing slash |
| `GROK_FALLBACK_AFTER_SECONDS` | unset (never) | If Grok has not answered in this many seconds, the built-in fallback runs on the next poll |
| `LONG_WAY_DB_PATH` | see above | SQLite file |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | unset | Browser key for route preview. See below |

When a webhook URL is empty, the payload is written to the driver activity log and the built-in fallback handles the step. Point the webhooks at real Grok routines and set `GROK_DEMO_AGENT=false` so the fallback does not also write the job.

Send `X-Skip-Fallback: true` when you want to play the agent yourself with curl.

## Route preview

The rider card has **Preview your route**. The open driver card has **Preview**. Both play the assigned road, `plan.routeId`, stop by stop along its legs.

Street view needs a browser key. Create `.env.local` (gitignored) and restart the dev server:

```bash
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=your-key
```

Enable these APIs for that key:

- Maps JavaScript API
- Street View Static API
- Map Tiles API

Restrict the key by HTTP referrer if it is used in a browser. With the key set, the preview samples the route about every 80 meters, finds outdoor Street View panoramas, and walks them with the camera aimed at the next point. A 3D flyover toggle appears when Photorealistic 3D Maps loads. Each leg also gets a Street View thumbnail on the ride card.

With no key, or if Google Maps fails to load, the preview still plays. The camera glides along the route line, the current leg is the caption, and the screen says “Add a Google Maps key for street view.”

## Workflows

**Intake.** A rider message is stored, then POSTed to `GROK_WEBHOOK_URL_INTAKE` with `callbackBaseUrl` and `instructions`. Grok asks one question at a time with `POST /api/rides/:id/reply`, then files the job with `POST /api/rides/:id/filed`. An unsafe message skips the questions and files a direct ride. While the ride is still `talking` and the last line is the rider’s, the thread shows “Grok is thinking…” and the seconds since that line.

**Dispatch.** The filed job is POSTed to `GROK_WEBHOOK_URL_DISPATCH` with the route catalog, soundtracks, driver names, `callbackBaseUrl`, and `instructions`. Grok POSTs `routeId`, `soundtrackId`, `driverName`, `brief`, and `pickupTime` to `/api/rides/:id/plan`. Until that lands, the driver board and `/ops` say “Waiting on Grok dispatch”.

The sequence, the signature, and the slow-reply fallback are in [ARCHITECTURE.md](ARCHITECTURE.md). Webhook fetches time out after 10 seconds. When `GROK_WEBHOOK_SECRET` is set, the body is signed as `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, t + "." + rawBody)>` in `GROK_WEBHOOK_SIGNATURE_HEADER`.

The fallback files a post-exam low North Campus ride as Maya on `arboretum` with Soft Landing. Eight extra minutes maps to the Arboretum (about 11 minutes). Fifteen maps to Argo River. Zero, or an unsafe rider, maps to that destination's direct route and clears the soundtrack.

## API

Rider and driver calls are open for the demo. Ride ids are unguessable except the two seeded ones. Grok callbacks require the agent key.

### `GET /api/health`

### `GET /api/rides`

The board. Talking rides are omitted. Urgent rides that are not done sort first.

```json
{ "rides": [], "activity": [] }
```

### `GET /api/rides/:id`

Poll about once a second. `{ "ride": { ... } }`

### `POST /api/rides`

Starts a conversation. `{ "text": "I'm sad, I need to go to North Campus" }`

### `POST /api/rides/:id/messages`

The next rider line. `{ "text": "8" }`

### `POST /api/rides/:id/reply`

Agent key. While the ride is `talking`, appends a Grok message. `{ "text": "Where are you headed?" }` must be 1–300 characters. Logged as `Grok asked <id>: …`.

### `POST /api/rides/:id/filed`

Agent key. Files the job, then fires dispatch. Omitted fields are filled from the conversation.

```json
{
  "pickup": "Ross School of Business",
  "destination": "Duderstadt",
  "mood": "post-exam low",
  "talk": "silence",
  "extraMinutes": 8,
  "rideType": "reset",
  "urgent": false,
  "fare": "$14"
}
```

Destinations: `Duderstadt`, `Bursley`, `Michigan Union`. Every destination has a direct route.

### `POST /api/rides/:id/plan`

Agent key.

```json
{
  "routeId": "arboretum",
  "soundtrackId": "soft-landing",
  "soundtrackName": "Soft Landing",
  "driverName": "Maya",
  "brief": "Post-exam low. Stay quiet unless they start. River way adds about 11 minutes.",
  "pickupTime": "6:22 PM"
}
```

Drivers: `Maya`, `Jordan`, `Alex`.

### `PATCH /api/rides/:id`

`{ "action": "accept" | "start" | "shorten" | "complete" }`

Accept marks the assigned ride. Start moves it to `en_route`. Complete moves `en_route` to `done`. Shorten sets `plan.routeId` to that destination's direct route and rewrites the brief. The rider map uses the same field, so the line changes with no Grok call.

## Routes

| routeId | Road | Destination | Extra |
| --- | --- | --- | --- |
| `fuller-direct` | Fuller Road to Duderstadt | Duderstadt | 0 |
| `arboretum` | Diag, Nichols Arboretum, Geddes, Gallup, Bonisteel, Duderstadt | Duderstadt | 11 |
| `argo` | Longer river loop | Duderstadt | 15 |
| `bursley-direct` | Fuller Road to Bursley | Bursley | 0 |
| `bursley` | Bursley / Baits by the Arb | Bursley | 11 |
| `union-direct` | State Street to the Union | Michigan Union | 0 |

Coordinates are real Ann Arbor places, in leg order, drawn as one line. The map takes a `routeId`.

## Deploy

```bash
docker build -t the-long-way . && docker run --rm -p 4721:4721 -e AGENT_API_KEY=replace-me the-long-way
```

The image is Node 22. SQLite lives in the container unless you mount a volume at `/app/data`. The server listens on `PORT` (4721 if unset).
