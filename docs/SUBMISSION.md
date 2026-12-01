# The Long Way

Kevin Na and Dennis Wang. AIET × SpaceXSI Grokathon, November 30, 2026. Theme: Automate a Business.

The Long Way is a scenic campus ride service in Ann Arbor. A rider tells Grok how they feel and where they are going. Grok is the office manager: it asks for the one fact still missing, files the job, and hands a driver a route, a soundtrack, and a short brief. The rider watches that road and can preview it. The driver accepts, starts, shortens, or completes the trip from the board. A rider who does not feel safe is filed urgent, on the direct route, with no extra minutes and no soundtrack.

## Judging criteria

| Criterion | How we meet it | Evidence |
| --- | --- | --- |
| Theme: Automate a Business | Grok runs intake and dispatch. The rider and the driver do not choose the road, the soundtrack, or the brief. | `lib/store.ts` (`postRiderMessage`, `fileRide`), `lib/interpret.ts`, `lib/dispatch.ts` |
| Two interfaces, each with a front end and a back end | Rider UI at `/` and `/ride`, backed by `POST /api/rides`, `POST /api/rides/:id/messages`, and `GET /api/rides/:id`. Driver UI at `/drive`, backed by `GET /api/rides` and `PATCH /api/rides/:id`. | `app/page.tsx`, `app/ride/page.tsx`, `app/drive/page.tsx`, `app/api/rides/route.ts`, `app/api/rides/[id]/route.ts`, `app/api/rides/[id]/messages/route.ts` |
| Two workflows, webhook-triggered, finished by the office agent | Each rider line posts `intake.message`. Filing posts `dispatch.filed`. The in-process fallback completes both when that webhook URL is empty. A hosted routine completes them by calling `/filed` and `/plan`. | `lib/store.ts` (`deliver`, `fallbackIntake`, `buildPlan` via `fileRide`), `.env.example` |
| Built in Cursor, as this app | The rider, the driver board, the catalog, and both workflows are this Next.js app. | `package.json`, `README.md` |
| Functionality | A ride moves `talking` → `filed` → `assigned` → `en_route` → `done`. Unsafe text skips the questions. The driver can accept, start, shorten, and complete. Shorten rewrites `plan.routeId`; the rider map polls that same field. | `lib/types.ts`, `lib/store.ts` (`applyAction`), `components/customer-thread.tsx`, `components/driver-board.tsx` |
| Architecture | One SQLite file, one catalog, one webhook sender, one validator on the way in. Diagrams below. | `lib/db.ts`, `lib/catalog.ts`, `lib/dispatch.ts` (`planFrom`) |
| Grok Bot usage | Two reusable routines below. Outbound events are `intake.message` and `dispatch.filed`. Inbound tools are `POST /api/rides/:id/filed` and `POST /api/rides/:id/plan` with `X-Agent-Key`. | `lib/store.ts`, `lib/auth.ts`, `app/api/rides/[id]/filed/route.ts`, `app/api/rides/[id]/plan/route.ts` |
| UI/UX | One job per surface: the rider talks, then sees a trip card; the driver reads a brief. Maize on a dark field, an 8px space scale, curb-sized actions. | `DESIGN.md`, `app/globals.css`, `components/driver-board.tsx` |
| Completeness | Send, Preview your route, Play, Pause, Close, 3D flyover (when the tiles load), Accept, Start, Shorten, and Complete are wired. A control that cannot apply yet is disabled, not a dead click. | `components/customer-thread.tsx`, `components/route-preview.tsx`, `components/driver-board.tsx` |
| Business feasibility | Campus rides with a coded price list, a labeled pricing assumption, and a labeled cost sketch. Safety overrides the scenic product. | `lib/interpret.ts` (`chooseFare`), the Business section below |
| Submission | This writeup, plus a two-minute shot list. | `docs/SUBMISSION.md`, `docs/DEMO_SCRIPT.md` |

No screenshot is stored in the repo. The frames to capture are the shots in `docs/DEMO_SCRIPT.md`.

## Workflow 1 — Intake

Reusable routine. Paste this into the Grok bot that receives rider messages.

### Trigger

The app POSTs JSON to `GROK_WEBHOOK_URL_INTAKE` after it stores a rider line. The body is built in `deliver` and `postRiderMessage` (`lib/store.ts`).

The request header is `content-type: application/json`. The app does not send a signature header. The fetch gives up after 4 seconds (`AbortSignal.timeout(4000)`).

The event name is `intake.message`. It fires on the first line (`POST /api/rides`) and on every later line (`POST /api/rides/:id/messages`).

### Input payload

The id and the timestamps in this example are illustrative. The fields are the ones `postRiderMessage` sends.

```json
{
  "event": "intake.message",
  "sentAt": "2026-11-30T23:00:00.000Z",
  "message": { "from": "rider", "text": "I'm sad, I need to go to North Campus" },
  "missing": ["extraMinutes", "talk"],
  "ride": {
    "rideId": "r_7kqm",
    "status": "talking",
    "pickup": null,
    "destination": null,
    "mood": null,
    "talk": null,
    "extraMinutes": null,
    "rideType": null,
    "urgent": false,
    "fare": null,
    "accepted": false,
    "messages": [{ "from": "rider", "text": "I'm sad, I need to go to North Campus" }],
    "plan": null,
    "updatedAt": "2026-11-30T23:00:00.000Z"
  }
}
```

`missing` is a subset of `destination`, `extraMinutes`, and `talk`, in that order. It is empty when the transcript already has all three, and it is empty when the transcript matches the unsafe check. `sentAt` is when the app sent the webhook.

### Instructions

You are the office manager for The Long Way, a scenic ride service in Ann Arbor. Read `message.text` and `ride.messages`. Ask one thing, or file the job. Do not ask two questions in one turn. Do not chat past the three facts.

1. If the rider does not feel safe, file immediately. Do not ask where, how long, or whether they want to talk. Set `urgent` true, `extraMinutes` 0, `rideType` `"direct"`, `talk` `"silence"`. Use the destination they named. If they named none, use `Michigan Union`.
2. Otherwise file only when `missing` is empty. You need a destination, extra minutes, and a talk preference.
3. If `missing` is not empty, ask the single next question and stop.
   - No destination: `Where are you headed?`
   - Destination known, no extra minutes: `{Place}. How many extra minutes do you want — 0, 8, or 15?` Place is North Campus for Duderstadt, The Union for Michigan Union, or Bursley.
   - Those two known, no talk preference: `On the way: silence, talk only if you start, or a chat?`
4. Destinations you may file: `Duderstadt` (the rider may say North Campus, Duderstadt, Dude, or Pierpont), `Bursley` (Bursley or Baits), `Michigan Union` (Union).
5. `extraMinutes` is only `0`, `8`, or `15`. Words count: zero, no extra, direct, fastest, right away, and asap are 0; eight is 8; fifteen is 15.
6. `talk` is only `silence`, `if_they_start`, or `chat`.
7. Mood, when you can name it: `unsafe`, `anxious`, `tired`, `post-exam low`, or `bright`. Sad, low, exam, final, and midterm language is `post-exam low`. Leave mood empty if none of those fit.
8. A post-exam-low ride with no pickup named is filed from Ross School of Business. Any other unnamed pickup is Central Campus.
9. `rideType` is `direct` when the ride is urgent or extra minutes are 0. It is `reset` for post-exam low, tired, or anxious with extra minutes. Otherwise it is `scenic`.
10. You may omit `fare`. The app then charges `$11` for urgent or 0 extra minutes, `$14` for 8, and `$18` for 15. If you send a fare, it must look like `$14` (a dollar sign and one to three digits).

### Tools and callbacks

| Call | When | Auth |
| --- | --- | --- |
| Write the one question onto the thread | A required fact is still missing, and the rider is not unsafe | In this build the fallback does this inside the process (`fallbackIntake` in `lib/store.ts`). There is no `POST /api/rides/:id/reply`. |
| `POST /api/rides/:id/filed` | Nothing is missing, or the rider is unsafe | `X-Agent-Key: <AGENT_API_KEY>` or `Authorization: Bearer <AGENT_API_KEY>`. Default key `long-way-demo-key`. |

Filed body, every field optional (the app fills gaps from the transcript):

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

`POST /api/rides/:id/messages` is the rider's pipe. Do not use it to ask a question. It stores another rider line and fires `intake.message` again.

Send header `X-Skip-Fallback: true` on `/filed` when you are the hosted routine and the fallback must not also file the job.

### Output

A filed ride, then the dispatch webhook. The HTTP response is `{ "ride": { ... } }` with `status` `"filed"` unless the dispatch fallback has already moved it to `"assigned"` in the same request.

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

An unsafe filing comes back `urgent: true`, `extraMinutes: 0`, `rideType: "direct"`, `talk: "silence"`, fare `$11`, destination `Michigan Union` unless the rider named another known place.

### Guardrails

- One question per turn, in the order destination, then extra minutes, then talk.
- Unsafe language skips the questions. The check in `isUrgentText` (`lib/interpret.ts`) matches "don't feel safe," "do not feel safe," "not safe," "unsafe," "scared," and "followed."
- Urgent forces extra minutes to 0 and `rideType` to `direct`, even if the body says otherwise.
- Unknown destination, an extra-minute value outside 0/8/15, or a talk value outside the three enums is a 400. The app will not guess those.
- Filing is allowed only while the ride is `talking` or `filed`. Anything later is a 409.
- Rider lines longer than 500 characters are rejected before the webhook.

### Failure handling

| What happened | What the app does | What the routine should do |
| --- | --- | --- |
| `GROK_WEBHOOK_URL_INTAKE` is empty | Logs `Intake webhook logged (GROK_WEBHOOK_URL_INTAKE unset)` and runs `fallbackIntake` in the same request. The rider sees the question or the filed job without waiting. | Leave the URL empty for a demo. The fallback asks the same one question, then calls `fileRide`. |
| `GROK_DEMO_AGENT` is `true` or `1` | The fallback runs even when a URL is set. | Turn it off (`false` or `0`) when a live routine is calling `/filed`, or both writers will file. |
| `GROK_DEMO_AGENT` is `false` or `0` | The fallback never runs. | The routine must call `/filed`. A missing fact has no reply route in this build, so the thread will not gain a question unless the URL is empty. |
| `GROK_DEMO_AGENT` unset | Fallback runs only when that webhook URL is empty. | Same as the empty-URL row. |
| Fetch times out at 4 seconds, or the URL errors | Logs `Intake webhook failed`. Does not throw to the rider. Does not start the fallback by itself. | A set URL plus a slow routine stalls in `talking` until something calls `/filed`. For a demo that must not stall, leave the URL empty. |
| 401 from `/filed` | Body `{ "error": "Missing or invalid X-Agent-Key" }` | Send the agent key. |
| 400 from `/filed` | Validation message, ride unchanged | Fix destination, extra minutes, or talk. Do not retry the same body. |
| 409 from `/filed` | The ride is no longer `talking` or `filed` | Stop. Do not file again. |

There is no `GROK_FALLBACK_AFTER_SECONDS` setting. The stall rule is the one in the table: empty URL, or `GROK_DEMO_AGENT` on.

## Workflow 2 — Dispatch

Reusable routine. Paste this into the Grok bot that receives a filed job.

### Trigger

`fileRide` POSTs JSON to `GROK_WEBHOOK_URL_DISPATCH` after the row is saved as `filed`. Same delivery rules as intake: `content-type: application/json`, no signature header, 4 second timeout. The event name is `dispatch.filed`.

### Input payload

The id and the timestamps in this example are illustrative. `catalog` in the live body is all six routes; one row is shown here.

```json
{
  "event": "dispatch.filed",
  "sentAt": "2026-11-30T23:04:00.000Z",
  "ride": {
    "rideId": "r_7kqm",
    "status": "filed",
    "pickup": "Ross School of Business",
    "destination": "Duderstadt",
    "mood": "post-exam low",
    "talk": "silence",
    "extraMinutes": 8,
    "rideType": "reset",
    "urgent": false,
    "fare": "$14",
    "accepted": false,
    "messages": [],
    "plan": null,
    "updatedAt": "2026-11-30T23:04:00.000Z"
  },
  "catalog": [
    {
      "routeId": "arboretum",
      "name": "Arboretum",
      "destination": "Duderstadt",
      "extraMinutes": 11,
      "moods": ["post-exam low", "low", "tired", "anxious"],
      "legs": ["Diag", "Nichols Arboretum", "Geddes", "Gallup", "Bonisteel", "Duderstadt"],
      "direct": false
    }
  ],
  "soundtracks": [
    { "soundtrackId": "soft-landing", "name": "Soft Landing", "moods": ["post-exam low", "low", "tired"] },
    { "soundtrackId": "still-water", "name": "Still Water", "moods": ["anxious"] },
    { "soundtrackId": "window-down", "name": "Window Down", "moods": ["bright"] }
  ],
  "drivers": ["Maya", "Jordan", "Alex"]
}
```

`catalog` rows omit coordinates. Rider `extraMinutes` is 0, 8, or 15. A route's own `extraMinutes` is 0, 11, or 15. Those are different numbers: asking for 8 minutes selects the Arboretum, which the catalog lists as about 11 minutes.

| routeId | Name | Ends at | Catalog extra minutes | Direct |
| --- | --- | --- | --- | --- |
| `fuller-direct` | Fuller Direct | Duderstadt | 0 | yes |
| `arboretum` | Arboretum | Duderstadt | 11 | no |
| `argo` | Argo River | Duderstadt | 15 | no |
| `bursley-direct` | Bursley Direct | Bursley | 0 | yes |
| `bursley` | Bursley Loop | Bursley | 11 | no |
| `union-direct` | Union Direct | Michigan Union | 0 | yes |

Drivers on the curb card: Maya, Volvo XC60; Jordan, Subaru Outback; Alex, Honda Accord (`lib/catalog.ts`). The webhook sends names only.

### Instructions

You are dispatch. Pick one route that ends at `ride.destination`, one driver, a soundtrack or none, a brief the driver can read at the curb, and a pickup clock time. Then POST the plan. Do not ask the rider anything.

House rules, matching `chooseRoute`, `pickSoundtrack`, `writeBrief`, and `buildPlan` in `lib/dispatch.ts`:

1. Urgent, `rideType` `"direct"`, or `extraMinutes` 0: the direct route for that destination. Soundtrack off. Driver Jordan when urgent, otherwise Alex.
2. Duderstadt and the rider asked for 15: `argo`. Duderstadt and the rider asked for 8: `arboretum`. Bursley with extra minutes: `bursley`. Michigan Union has only `union-direct`.
3. Soundtrack only when `rideType` is `reset`, the ride is not urgent, and the route is not direct. Anxious → `still-water`. Bright → `window-down`. Any other reset mood, including post-exam low, → `soft-landing`. Send `soundtrackId` null otherwise. A scenic ride that is not a reset gets no soundtrack.
4. Driver: Jordan if urgent, Maya if `rideType` is `reset`, Alex otherwise.
5. Brief, one or two sentences, at least 8 characters. Urgent: `Does not feel safe. Direct route only. No soundtrack. No extra time. Don't make them talk.` Otherwise: the mood, then the talk line (`Stay quiet unless they start.` / `Talk only if they start.` / `They're up for a chat.`), then the road. Arboretum uses `River way adds about 11 minutes.` A direct road uses `Direct route.`
6. `pickupTime` is a clock string in America/Detroit, the same shape `pickupLabel` writes (`6:22 PM`). The fallback uses four minutes after the call (`Date.now() + 4 * 60 * 1000` in `buildPlan`). The API stores the string you send. It does not add minutes and it does not check the zone.

### Tools and callbacks

`POST /api/rides/:id/plan` with `X-Agent-Key` or `Authorization: Bearer`.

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

Use `soundtrackId: null` when the ride is quiet. The app clears the soundtrack itself when the ride is urgent, the ride type is direct, or the chosen route is direct.

### Output

The saved plan on the ride, `status` `"assigned"`. The rider thread gains one confirmation. Non-urgent shape, from `confirmation` in `lib/interpret.ts`:

`Maya has the Arboretum route. Soft Landing is on. Pickup at Ross School of Business, 6:22 PM. $14.`

Urgent shape:

`Jordan is on the way, direct, no soundtrack. Pickup at Central Campus, 6:24 PM. $11.`

The driver board and the rider card both read this row. `GET /api/rides/:id` is the rider poll, about once a second. `GET /api/rides` is the board: talking rides are hidden, open urgent rides sort first.

### Guardrails

The checks in `planFrom` (`lib/dispatch.ts`) reject the POST with 400:

- `routeId` must be in the catalog.
- The route's destination must equal `ride.destination`.
- An urgent ride, or a ride whose type is `direct`, must use a route with `direct: true`.
- `driverName` must be Maya, Jordan, or Alex.
- `brief` is trimmed, cut at 400 characters, and must be at least 8 characters.
- `pickupTime` is required, trimmed, and cut at 40 characters.
- A soundtrack id, when set, must be `soft-landing`, `still-water`, or `window-down`.

Planning is allowed when the ride is `filed` or already `assigned`. Any other status is 409, `File the ride before planning it`.

### Failure handling

| What happened | What the app does | What the routine should do |
| --- | --- | --- |
| `GROK_WEBHOOK_URL_DISPATCH` is empty | Logs `Dispatch webhook logged (GROK_WEBHOOK_URL_DISPATCH unset)` and runs `buildPlan` in the same request. | Leave the URL empty for a demo. The rider's filed response already includes the plan. |
| `GROK_DEMO_AGENT` is `true` or `1` | Fallback plans even if a URL is set. | Set it `false` when this routine is live, or the fallback will also write a plan. |
| `GROK_DEMO_AGENT` is `false` or `0` | Fallback never plans. | This routine must POST `/plan`. Until it does, the rider sees "Dispatch is assigning a driver." |
| Fetch fails or hits 4 seconds | Logs `Dispatch webhook failed`. The ride stays `filed`. | Retry `/plan` once the checks above pass. An empty URL is the path that does not wait. |
| 400 | The error string from `planFrom`. Nothing is saved. | Change the route, driver, soundtrack, brief, or pickup time. Do not resend the rejected body. |
| 401 | Invalid or missing agent key | Send `X-Agent-Key`. |

After a plan exists, the driver — not this routine — moves the ride:

| Action | From | Result |
| --- | --- | --- |
| `accept` | `assigned`, not yet accepted | `accepted` true. Status stays `assigned`. |
| `start` | accepted and `assigned` | `en_route` |
| `shorten` | `assigned` or `en_route`, and the route is not already direct | `plan.routeId` becomes that destination's direct route. The brief gains `Direct route. Shortened from the long way.` The rider map follows. No webhook. |
| `complete` | `en_route` | `done` |

`PATCH /api/rides/:id` with `{ "action": "accept" | "start" | "shorten" | "complete" }` is open for the demo. It does not use the agent key.

## Architecture

```mermaid
flowchart LR
  subgraph surfaces [Surfaces]
    RideUI["/ and /ride"]
    DriveUI["/drive board and activity"]
  end
  subgraph http [HTTP]
    RiderAPI["POST /api/rides and /messages, GET /api/rides/:id"]
    DriverAPI["GET /api/rides, PATCH /api/rides/:id"]
    AgentAPI["POST /filed and POST /plan"]
  end
  subgraph office [Office process]
    Store["lib/store.ts"]
    Interpret["lib/interpret.ts"]
    Dispatch["lib/dispatch.ts"]
    Catalog["lib/catalog.ts"]
    DB[("SQLite rides.db")]
  end
  subgraph agents [Agent]
    IntakeHook["intake.message"]
    DispatchHook["dispatch.filed"]
    Fallback["Fallback when that URL is empty"]
  end
  Preview["Route preview"]
  Maps["Street View, 3D tiles, or dark-map glide"]

  RideUI --> RiderAPI
  DriveUI --> DriverAPI
  RiderAPI --> Store
  DriverAPI --> Store
  AgentAPI --> Store
  Store --> Interpret
  Store --> Dispatch
  Dispatch --> Catalog
  Store --> DB
  Store --> IntakeHook
  Store --> DispatchHook
  Store --> Fallback
  Fallback --> Store
  RideUI --> Preview
  DriveUI --> Preview
  Preview --> Maps
```

The dev database is `/tmp/long-way/rides.db`. Production uses `data/rides.db`. `LONG_WAY_DB_PATH` overrides both. The server listens on `PORT`, default 4721. `GET /api/health` returns `{ "ok": true, "service": "the-long-way" }`.

Activity is the right-hand column on `/drive`. Each webhook attempt is a sentence: logged because the URL was unset, delivered with an HTTP status, or failed. The column does not render the JSON. The payload is stored on the activity row. There is no separate ops route in this app.

### Intake sequence

```mermaid
sequenceDiagram
  participant Rider
  participant App
  participant DB as SQLite
  participant Hook as Intake webhook
  Rider->>App: POST /api/rides or /messages
  App->>DB: append the rider line, status talking
  App->>Hook: POST intake.message
  alt URL empty, or GROK_DEMO_AGENT on
    App->>App: fallbackIntake
    alt A fact is missing and the rider is not unsafe
      App->>DB: one Grok question
    else Unsafe, or destination, minutes, and talk are present
      App->>App: fileRide
      App->>DB: status filed
    end
  else URL set and fallback off
    Hook-->>App: hosted routine
    Note over Hook, App: The routine POSTs /filed when it can file. This build has no route for it to post a question.
  end
```

### Dispatch sequence

```mermaid
sequenceDiagram
  participant App
  participant DB as SQLite
  participant Hook as Dispatch webhook
  participant Driver
  participant Rider
  App->>DB: status filed
  App->>Hook: POST dispatch.filed with ride, catalog, soundtracks, drivers
  alt URL empty, or GROK_DEMO_AGENT on
    App->>App: buildPlan
  else URL set and fallback off
    Hook->>App: POST /api/rides/:id/plan
    App->>App: planFrom
  end
  App->>DB: status assigned, plan JSON, confirmation message
  Driver->>App: PATCH accept, start, shorten, or complete
  Rider->>App: GET /api/rides/:id about once a second
  Note over Rider, Driver: Shorten writes plan.routeId. Both screens read that field.
```

### Route preview

`Preview your route` on the rider card and `Preview` on the open driver card open the same modal (`components/route-preview.tsx`). The path is sampled about every 80 meters (`traceRoute` in `lib/route-path.ts`). With `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` set, the modal looks up outdoor Street View panoramas within 50 meters and, when Photorealistic 3D Maps loads, shows a `3D flyover` control. With no key, or if Maps fails to load, the camera glides along the maize line on the dark basemap and the footer reads `Add a Google Maps key for street view.` The app theme stays dark either way (`color-scheme: dark` in `app/globals.css`). A Street View photograph can be a daylight frame inside that dark chrome.

Coordinates in `lib/catalog.ts` are real Ann Arbor places in leg order. The line is a clean trace through those places, not turn-by-turn road geometry.

### Seeded board

Two rides ship with a fresh database (`lib/db.ts`):

| Id | Rider line | Result |
| --- | --- | --- |
| `r_100` | "I'm sad, I need to go to North Campus," then 8, then silence | Maya, Arboretum, Soft Landing, Ross, pickup 6:22 PM, $14 |
| `r_200` | "I don't feel safe." | Urgent. Jordan, Union Direct, no soundtrack, $11, pickup 6:24 PM |

Open `/ride` and the page loads `r_100`. Open `/ride?new=1` to start a blank thread. `/ride?id=r_200` is the urgent card.

## Business feasibility

### Customer

The rider is someone moving around the University of Michigan campus in Ann Arbor: Central Campus (Ross, the Diag, the Union) to North Campus (Duderstadt) or Bursley, or the reverse. The scenic product is for a rider who wants the longer road and a set mood on the way, especially the post-exam quiet the sample ride is built around. The direct product is the same car when they want no extra time, and it is the only product when they do not feel safe.

The employee is the driver on `/drive`. Three names are in the catalog: Maya, Jordan, and Alex. The board is one open brief, a queue, and the activity list. Urgent work sorts to the top until it is done.

### Pricing hypothesis (assumption)

The dollar amounts below are the prices the app writes in `chooseFare` (`lib/interpret.ts`). They are the offer encoded in the product. They are not a survey, a competitor scrape, or evidence that riders will pay them.

Assumption: a rider will pay more for time than for a different car. The three tested prices are $11 when the ride is direct or urgent, $14 when they ask for 8 extra minutes, and $18 when they ask for 15. The scenic premium is the whole hypothesis. We have not measured willingness to pay.

A shorten does not reprice the fare. The $14 or $18 stays on the card after the driver cuts back to the direct road.

### Unit economics (estimate)

The fares in the first row are the app's prices. Every other dollar figure in this table is an assumption for a sketch. None of them is a wage, a fuel quote, an insurance premium, or a number from this repository.

| | Direct or urgent | Asked for 8 extra minutes | Asked for 15 extra minutes |
| --- | --- | --- | --- |
| Fare the app charges | $11 | $14 | $18 |
| Assumed driver pay | $8 | $10 | $12 |
| Assumed fuel and wear | $2 | $3 | $4 |
| Illustrated remainder before insurance, idle time, and payment fees | $1 | $1 | $2 |

Estimate, not a forecast: on these assumptions a single trip clears about a dollar or two before the costs the table leaves out. Idle time between rides can erase that. A night of urgent direct rides is the thin end of the sketch. The $18 river ride is the one with a slightly wider remainder, and only if the extra miles do not add a second unpaid deadhead. Insurance, parking, and card fees are omitted on purpose.

### Why a Grok-run office costs less

Intake and dispatch are the dispatcher's job: read the thread, ask for the missing fact, pick a road that actually ends at the destination, pick a person, and write the curb note. Those two routines are that job. The driver is paid to drive and to make the curb calls (accept, start, shorten, complete), not to interview the rider. An unsafe message skips the interview, so the office does less work on the trip that should move first. When the webhook URL is empty, the same rules run in the request, so a demo — and a dropped webhook, if `GROK_DEMO_AGENT` is on — does not need a person sitting in the thread.

### Risks and safety

Safety outranks the scenic product. `isUrgentText` matches a short list of phrases (don't feel safe, not safe, unsafe, scared, followed). On a match the app asks nothing, forces 0 extra minutes, `direct`, and silence, defaults an unnamed destination to the Michigan Union, charges $11, assigns Jordan in the fallback, and strips the soundtrack. `planFrom` rejects a scenic route for that ride. Open urgent rides sort above everything else on `/drive`. A phrase outside that list is not treated as unsafe. That is a real gap: the check is a regex, not a judgment.

Other risks of this build:

- Rider and driver routes are open. Only `/filed` and `/plan` require the agent key. The two seeded ids are public. Other ids are short unguessable strings, not an access policy.
- The default agent key is `long-way-demo-key`.
- Outbound webhooks are unsigned JSON. Anyone who can see the URL can read the payload; the URL is not itself an auth scheme for the callbacks, because callbacks check the agent key.
- A live webhook URL with `GROK_DEMO_AGENT` left on lets the fallback and the routine both write. Set `GROK_DEMO_AGENT=false` for a hosted routine.
- A live URL with the fallback off waits forever if the routine never calls back. The 4 second timeout only logs the failure.
- The map line is a trace through places, not a driving route. The brief's "about 11 minutes" is the catalog's extra on the Arboretum, not a measured drive.
- Street View needs a browser key. Without it the preview still plays, as a glide on the dark map.
