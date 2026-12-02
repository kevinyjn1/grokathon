# Architecture

The Long Way is a campus ride desk in Ann Arbor. Riders and drivers talk to a Next.js app. Grok Bot is the office manager, on two routines. The app stores the ride, sends a signed webhook, and waits for Grok to call back.

Port is `4721` unless `PUBLIC_BASE_URL` says otherwise. Ride records, `GET` and `POST /api/rides`, `POST /api/rides/:id/messages`, and `PATCH /api/rides/:id` are unchanged. The road callback is `POST /api/rides/:id/road`. The driver callback is `POST /api/rides/:id/plan`.

Names come from one list each. Destinations are the campus places. Roads are the filmed roads in `data/routes.json`. Drivers are the crew roster (`lib/crew.ts`, with live duty from the demo roster). Soundtracks are `soft-landing`, `still-water`, and `window-down`.

Callbacks send `X-Agent-Key` or `Authorization: Bearer`. The value is `AGENT_API_KEY` and nothing else. If that variable is unset, every callback is rejected with 401 and `/ops` shows a warning.

`callbackBaseUrl` is `PUBLIC_BASE_URL` when that is set, otherwise the request origin, otherwise `http://localhost:4721`.

## Intake

When the rider finishes "Who is riding?", the app creates the ride and POSTs `intake.request` to `GROK_WEBHOOK_URL_INTAKE`.

```json
{
  "event": "intake.request",
  "ride": {
    "rideId": "r_abcd",
    "pickup": "Michigan Union",
    "destination": "North Campus (Pierpont Commons)",
    "mood": "tired",
    "persona": "current_student",
    "major": "Engineering"
  },
  "options": [
    {
      "routeId": "arb-and-river",
      "name": "Arb & River",
      "extraMinutes": 4,
      "price": "$14",
      "tags": ["trees", "river"]
    }
  ],
  "callbackBaseUrl": "https://example.trycloudflare.com",
  "instructions": "Pick one routeId from options. POST {callbackBaseUrl}/api/rides/{rideId}/road {\"routeId\",\"reason\"}. Send header X-Agent-Key.",
  "sentAt": "2026-12-01T23:51:21.000Z"
}
```

`options` is every filmed road that can serve that exact pickup and destination. If none reach, the list is the single closest road.

The rider stays on "Grok is picking your road" until this callback:

```http
POST {callbackBaseUrl}/api/rides/{rideId}/road
Content-Type: application/json
X-Agent-Key: <AGENT_API_KEY>
```

```json
{ "routeId": "arb-and-river", "reason": "You said you are tired, and a current student is riding, so I picked Arb & River." }
```

`routeId` must be one of the ids in `options`. Any other id returns 400 and the body lists the allowed ids. The app then shows that road and Grok's reason.

## Dispatch

When the rider taps Confirm, the ride waits with no driver, plan, or soundtrack, and the app POSTs `dispatch.requested` to `GROK_WEBHOOK_URL_DISPATCH`.

```json
{
  "event": "dispatch.requested",
  "ride": {
    "rideId": "r_abcd",
    "pickup": "Michigan Union",
    "destination": "North Campus (Pierpont Commons)",
    "mood": "tired",
    "persona": "current_student",
    "major": "Engineering",
    "routeId": "arb-and-river",
    "routeName": "Arb & River",
    "reason": "You said you are tired, and a current student is riding, so I picked Arb & River.",
    "fare": "$14"
  },
  "freeDrivers": [
    { "name": "Alex", "car": "Model Y" },
    { "name": "Sam", "car": "Model 3" }
  ],
  "soundtracks": [
    { "soundtrackId": "soft-landing", "name": "Soft Landing", "moods": ["post-exam low", "low", "tired"] },
    { "soundtrackId": "still-water", "name": "Still Water", "moods": ["anxious"] },
    { "soundtrackId": "window-down", "name": "Window Down", "moods": ["bright"] }
  ],
  "callbackBaseUrl": "https://example.trycloudflare.com",
  "instructions": "Assign one driverName from freeDrivers and one soundtrackId. POST {callbackBaseUrl}/api/rides/{rideId}/plan {\"driverName\",\"soundtrackId\",\"brief\",\"pickupTime\"}. Send header X-Agent-Key.",
  "sentAt": "2026-12-01T23:52:00.000Z"
}
```

`freeDrivers` is the crew roster, only drivers marked Free, with the name and car the board shows.

The rider sees "Finding your driver" until this callback:

```http
POST {callbackBaseUrl}/api/rides/{rideId}/plan
Content-Type: application/json
X-Agent-Key: <AGENT_API_KEY>
```

```json
{
  "driverName": "Alex",
  "soundtrackId": "soft-landing",
  "brief": "Tired. Current student. Arb & River.",
  "pickupTime": "6:55 PM"
}
```

`driverName` must be one of the names in `freeDrivers`. Any other name returns 400 and the body lists the allowed names. `soundtrackId` must be one of the soundtrack ids. The driver then appears on the rider phone, the driver phone, and the crew board.

## If Grok is slow

When the webhook URL is empty, that step is filled at once and labeled Fallback. When the URL is set, the app waits `GROK_FALLBACK_AFTER_SECONDS`. If no callback has arrived, the same built-in choice runs and is labeled Fallback. A Grok callback is labeled Grok with the seconds it took. `/demo` and `/ops` both use those labels. "Run a ride" sends the same two webhooks.

## Signing

When `GROK_WEBHOOK_SECRET` is set, each outbound POST is signed over the exact bytes of the body.

1. `t` is the unix time in seconds.
2. `v1` is hex HMAC-SHA256 of the secret over `` `${t}.${rawBody}` ``.
3. The header named by `GROK_WEBHOOK_SIGNATURE_HEADER` (default `X-LongWay-Signature`) is `t=<t>,v1=<hex>`.

The fetch timeout is 10 seconds. Ops records the HTTP status, whether a signature was attached, and the Grok callback that followed, with the latency between the webhook and that callback.

## Sequence

```mermaid
sequenceDiagram
  participant Rider
  participant App
  participant Intake as Grok Intake
  participant Dispatch as Grok Dispatch
  participant Driver

  Rider->>App: finishes who is riding
  App->>Intake: intake.request
  Note over Rider,App: Grok is picking your road
  Intake->>App: POST /api/rides/:id/road {routeId, reason}
  Rider->>App: Confirm
  App->>Dispatch: dispatch.requested
  Note over Rider,App: Finding your driver
  Dispatch->>App: POST /api/rides/:id/plan {driverName, soundtrackId, brief, pickupTime}
  App-->>Rider: ride card
  App-->>Driver: board and brief
```

`/ops` reads the same activity log. Each webhook row names the workflow (Intake or Dispatch), the delivery status, whether the signature header was set, and the callback that followed.
