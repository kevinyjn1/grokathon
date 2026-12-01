"""Fire the two Grok webhooks. The servers do not invent an answer."""

import threading
import time
import urllib.error

from ledger import get_ride, issue_token, list_drivers, update_ride
from office import callback_url, check_fields, env, post_webhook
from pricing import fare

FAILED = "The call to Grok failed before a run started."


def spawn(fn, ride_id):
    def guard():
        try:
            fn(ride_id)
        except Exception as exc:
            print(f"grok call failed for {ride_id}: {exc}", flush=True)
            ride = get_ride(ride_id)
            if ride and (ride["intake_run_id"] or ride["dispatch_run_id"]):
                return
            update_ride(ride_id, error=FAILED, crew_error=FAILED, rider_message=FAILED)

    threading.Thread(target=guard, daemon=True).start()


def fire_intake_for(ride_id, stops):
    url = env("GROK_INTAKE_WEBHOOK_URL")
    token = env("GROK_INTAKE_BEARER")
    if not url or not token:
        update_ride(ride_id, error="The intake routine URL and bearer key are not set.")
        return
    ride = get_ride(ride_id)
    callback_token = issue_token(ride_id, "intake")
    target = callback_url("intake", callback_token)
    if not target:
        update_ride(ride_id, error="PUBLIC_BASE_URL is not set, so Grok has nowhere to call back.")
        return
    update_ride(ride_id, intake_started_at=time.time(), error=None)
    payload = {
        "rideId": ride["id"],
        "callbackUrl": target,
        "mood": ride["mood"],
        "destination": ride["destination"],
        "destinationId": ride["destination_id"],
        "talk": ride["talk"],
        "note": ride["note"],
        "spareMinutes": ride["spare_minutes"],
        "pickup": "Ross",
        "directMinutes": ride["direct_minutes"],
        "directPrice": ride["direct_price"],
        "scenicMinutes": ride["scenic_minutes"],
        "scenicExtraMinutes": ride["scenic_extra"],
        "scenicPrice": ride["scenic_price"],
        "stops": stops,
    }
    _send("intake", url, token, payload, ride_id)


def fire_dispatch(ride_id):
    url = env("GROK_DISPATCH_WEBHOOK_URL")
    token = env("GROK_DISPATCH_BEARER")
    if not url or not token:
        update_ride(ride_id, error="The dispatch routine URL and bearer key are not set.")
        return
    ride = get_ride(ride_id)
    callback_token = issue_token(ride_id, "dispatch")
    target = callback_url("dispatch", callback_token)
    if not target:
        update_ride(ride_id, error="PUBLIC_BASE_URL is not set, so Grok has nowhere to call back.")
        return
    choice = ride["route_choice"]
    minutes = ride["scenic_minutes"] if choice == "scenic" else ride["direct_minutes"]
    price = fare(ride["direct_minutes"], ride["scenic_extra"] if choice == "scenic" else 0)
    roster = []
    for driver in list_drivers():
        roster.append(
            {
                "name": driver["name"],
                "talk": driver["talk"],
                "shift": driver["shift"],
                "busyUntil": driver["busyUntil"],
                "activeJob": driver["activeJob"],
                "available": driver["available"],
                "minutesAway": driver["minutesAway"],
            }
        )
    payload = {
        "rideId": ride["id"],
        "callbackUrl": target,
        "destination": ride["destination"],
        "routeChoice": choice,
        "minutes": minutes,
        "price": price,
        "urgent": bool(ride["urgent"]),
        "talk": ride["talk"],
        "note": ride["note"],
        "driverBrief": ride["driver_brief"] or "",
        "roster": roster,
    }
    update_ride(ride_id, status="dispatching", dispatch_started_at=time.time(), error=None)
    _send("dispatch", url, token, payload, ride_id)


def _send(kind, url, token, payload, ride_id):
    problems = check_fields("intakeWebhook" if kind == "intake" else "dispatchWebhook", payload)
    if kind == "dispatch":
        for item in payload["roster"]:
            problems.extend(check_fields("rosterItem", item))
    if problems:
        message = " ".join(problems)
        update_ride(ride_id, error=message, crew_error=message)
        print(f"{kind} webhook not sent for {ride_id}: {message}", flush=True)
        return
    try:
        status, run, seconds = post_webhook(url, token, payload)
    except (urllib.error.URLError, TimeoutError):
        update_ride(ride_id, error=FAILED, crew_error=FAILED, rider_message=FAILED)
        print(f"{kind} webhook failed for {ride_id}", flush=True)
        return
    print(f"{kind} webhook {status} in {seconds:.1f}s run {run or '-'}", flush=True)
    column = "intake_run_id" if kind == "intake" else "dispatch_run_id"
    if status == 200:
        update_ride(ride_id, **{column: run})
    else:
        update_ride(ride_id, error="Grok did not start the run.")
