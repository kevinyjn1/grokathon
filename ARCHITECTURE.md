# Architecture

The Long Way is a campus ride desk in Ann Arbor. Riders and drivers talk to a Next.js app. Grok Bot is the office manager, on two routines. The app stores the ride, sends a signed webhook, and waits for Grok to call back.

Port is `4721`. Ride records, `GET` and `POST /api/rides`, `POST /api/rides/:id/messages`, `POST /api/rides/:id/filed`, `POST /api/rides/:id/plan`, and `PATCH /api/rides/:id` are unchanged. `POST /api/rides/:id/reply` is the new intake callback.

## Intake

A rider message is stored, then POSTed to `GROK_WEBHOOK_URL_INTAKE` as `intake.message`.

The body includes the ride, the new message, the fields still missing, `callbackBaseUrl`, `instructions`, and `sentAt`. `callbackBaseUrl` is `PUBLIC_BASE_URL` when that is set, otherwise the request origin, otherwise `http://localhost:4721`.

The Intake routine asks one question at a time, or files the job when it has enough:

- `POST /api/rides/:id/reply` with `{ "text" }` while the ride is `talking`. The text is 1–300 characters. It is appended as a message from Grok and logged as `Grok asked <id>: …`.
- `POST /api/rides/:id/filed` when destination, extra minutes (`0`, `8`, or `15`), and talk (`silence`, `if_they_start`, or `chat`) are known.

Both callbacks send `X-Agent-Key` or `Authorization: Bearer`. An unsafe message (“I don’t feel safe”) should be filed immediately as a direct ride with no soundtrack. The rider sees “Grok is thinking…” with an elapsed timer until a Grok message arrives or the status leaves `talking`.

## Dispatch

Filing the job POSTs `dispatch.filed` to `GROK_WEBHOOK_URL_DISPATCH`. The body includes the ride, the route catalog, soundtracks, driver names, `callbackBaseUrl`, `instructions`, and `sentAt`.

The Dispatch routine assigns the ride:

- `POST /api/rides/:id/plan` with `routeId`, `soundtrackId`, `soundtrackName`, `driverName`, `brief`, and `pickupTime`.

The driver board and the rider card both read that save. Until the plan arrives, a filed ride shows “Waiting on Grok dispatch” on the driver board and on `/ops`, with the time since it was filed.

## Signing

When `GROK_WEBHOOK_SECRET` is set, each outbound POST is signed over the exact bytes of the body.

1. `t` is the unix time in seconds.
2. `v1` is hex HMAC-SHA256 of the secret over `` `${t}.${rawBody}` ``.
3. The header named by `GROK_WEBHOOK_SIGNATURE_HEADER` (default `X-LongWay-Signature`) is `t=<t>,v1=<hex>`.

The fetch timeout is 10 seconds. Ops records the HTTP status, whether a signature was attached, and the Grok callback that followed, with the latency between the webhook and that callback.

## If Grok is slow

`GROK_DEMO_AGENT` still controls the immediate fallback: `true` always, `false` never, unset only when that webhook URL is empty.

`GROK_FALLBACK_AFTER_SECONDS` is separate. Unset means never. When it is a positive number of seconds, the next poll of a ride that is still waiting runs the same built-in fallback: the next intake question or a filing, then a dispatch plan if the ride is filed and still has no plan. A live demo does not sit on a spinner if the routine stalls. The fallback does not run once Grok has replied or written a plan.

## Sequence

```mermaid
sequenceDiagram
  participant Rider
  participant App
  participant Intake as Grok Intake
  participant Dispatch as Grok Dispatch
  participant Driver

  Rider->>App: POST /api/rides {text}
  App->>Intake: intake.message signed
  Note over Rider,App: Grok is thinking…
  Intake->>App: POST /api/rides/:id/reply {text}
  App-->>Rider: poll shows the question
  Rider->>App: POST /api/rides/:id/messages {text}
  App->>Intake: intake.message signed
  Intake->>App: POST /api/rides/:id/filed
  App->>Dispatch: dispatch.filed signed
  Note over Driver,App: Waiting on Grok dispatch
  Dispatch->>App: POST /api/rides/:id/plan
  App-->>Rider: ride card
  App-->>Driver: board and brief
```

`/ops` reads the same activity log. Each webhook row names the workflow (Intake or Dispatch), the delivery status, whether the signature header was set, and the callback that followed.
