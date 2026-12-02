"""Fire the two Grok webhooks. The servers do not invent an answer."""

import json
import threading
import time
from ledger import (
    begin_attempt,
    begin_run,
    get_ride,
    issue_token,
    list_drivers,
    note_ack,
    past_rides,
    queue_dispatch,
    shift_minutes_left,
    tunnel_blocks,
    update_ride,
)
from office import callback_url, check_fields, env, post_webhook
from places import choose_via
from routing import bad_place_ids, clean_place_ids, ensure_screen, screen_finished, table

FAILED = "The call to Grok failed before a run started."
SLOW_ACK = "Grok did not acknowledge within 8 seconds; a run may have started"


def clock_now():
    return time.strftime("%-I:%M %p", time.localtime()).lstrip()


def past_for(ride):
    return past_rides(ride.get("rider_key"), ride["id"])


def offer_places(ride):
    if ride.get("pickup_lat") is None or ride.get("dest_lat") is None:
        return []
    origin = (ride["pickup_lat"], ride["pickup_lng"])
    dest = (ride["dest_lat"], ride["dest_lng"])
    direct = int(ride["direct_minutes"])
    ensure_screen(origin, dest)
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        if len(clean_place_ids(origin, dest)) >= 4 or screen_finished(origin, dest):
            break
        time.sleep(0.05)
    clean = clean_place_ids(origin, dest)
    blocked = bad_place_ids(origin, dest)
    found = []
    for place, point, seconds in choose_via(origin, dest):
        if place.get("id") not in clean or place.get("id") in blocked:
            continue
        if point is None or seconds is None:
            continue
        detour = int(round(seconds / 60)) - direct
        if detour < 0:
            detour = 0
        if detour < 2 or detour > 25:
            continue
        found.append(
            {
                "id": place["id"],
                "name": place["name"],
                "kind": place["kind"],
                "about": place["line"],
                "afterDark": place["afterDark"],
                "detourMinutes": detour,
                "point": {"lat": point[0], "lng": point[1]},
            }
        )
    return found


def grok_places(offered):
    """The list Grok sees. The road point stays on the ride and is not sent."""
    sent = []
    for place in offered:
        sent.append({key: value for key, value in place.items() if key != "point"})
    return sent


def chosen_option(ride):
    raw = ride.get("options_json") or ""
    try:
        data = json.loads(raw) if raw else {}
    except json.JSONDecodeError:
        data = {}
    for item in data.get("options") or []:
        if item.get("name") == ride.get("chosen_name"):
            return item
    return {
        "name": ride.get("chosen_name") or "Straight there",
        "minutes": ride["direct_minutes"],
        "extraMinutes": 0,
        "places": [],
    }


def shift_left(hour):
    return shift_minutes_left(hour)


def minutes_away(driver, ride):
    fallback = driver.get("minutesAway") or 0
    if driver.get("waitLat") is None or ride.get("pickup_lat") is None:
        return fallback
    matrix = table([(driver["waitLat"], driver["waitLng"]), (ride["pickup_lat"], ride["pickup_lng"])])
    if not matrix or matrix[0][1] is None:
        return fallback
    return max(1, int(round(matrix[0][1] / 60)))


def spawn(fn, ride_id):
    def guard():
        try:
            fn(ride_id)
        except Exception as exc:
            print(f"grok call failed for {ride_id}: {exc}", flush=True)
            update_ride(ride_id, error=FAILED, crew_error=FAILED, rider_message=FAILED)

    threading.Thread(target=guard, daemon=True).start()


def fire_intake_for(ride_id, stops=None):
    if tunnel_blocks():
        return
    if not begin_attempt(ride_id, "intake"):
        return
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
    offered = offer_places(ride)
    update_ride(ride_id, places_json=json.dumps(offered))
    offered = grok_places(offered)
    ride = get_ride(ride_id)
    said = {}
    if ride.get("said_json"):
        try:
            said = json.loads(ride["said_json"])
        except json.JSONDecodeError:
            said = {}
    payload = {
        "rideId": ride["id"],
        "callbackUrl": target,
        "noteUrl": callback_url("note", callback_token),
        "now": clock_now(),
        "date": time.strftime("%B %-d, %Y"),
        "pickupName": ride.get("pickup_name") or "a pinned place",
        "destinationName": ride["destination"],
        "directMinutes": ride["direct_minutes"],
        "spareMinutes": ride["spare_minutes"],
        "mood": ride["mood"] or "",
        "talk": ride["talk"] or "",
        "note": ride["note"] or "",
        "said": said,
        "riderKey": ride.get("rider_key") or ride["id"],
        "riderName": ride.get("rider_name") or "",
        "pastRides": past_for(ride),
        "places": offered,
    }
    if ride.get("asked"):
        payload["asked"] = ride["asked"]
        payload["replied"] = ride.get("replied") or ""
    _send("intake", url, token, payload, ride_id)


def fire_dispatch(ride_id):
    if tunnel_blocks():
        queue_dispatch(ride_id)
        return
    if not begin_attempt(ride_id, "dispatch"):
        return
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
    chosen = chosen_option(ride)
    roster = []
    for driver in list_drivers():
        roster.append(
            {
                "name": driver["name"],
                "talk": driver["talk"],
                "shift": driver["shift"],
                "busyUntil": driver["busyUntil"],
                "shiftEndsInMinutes": shift_left(driver.get("shiftEnd")),
                "waitingAt": driver.get("waitingAt") or "a pinned place",
                "minutesAway": minutes_away(driver, ride),
                "ridesTonight": driver.get("ridesTonight") or 0,
                "car": driver.get("car") or "a car",
                "knows": driver.get("knows") or "the city",
                "activeJob": driver["activeJob"],
                "available": driver["available"],
            }
        )
    checked = []
    if ride.get("checked_json"):
        try:
            checked = json.loads(ride["checked_json"])
        except json.JSONDecodeError:
            checked = []
    payload = {
        "rideId": ride["id"],
        "callbackUrl": target,
        "noteUrl": callback_url("note", callback_token),
        "now": clock_now(),
        "pickupName": ride.get("pickup_name") or "a pinned place",
        "destinationName": ride["destination"],
        "option": {
            "name": chosen["name"],
            "minutes": chosen["minutes"],
            "extraMinutes": chosen["extraMinutes"],
            "places": chosen["places"],
        },
        "urgent": bool(ride["urgent"]),
        "mood": ride["mood"] or "",
        "talk": ride["talk"] or "",
        "note": ride["note"] or "",
        "riderKey": ride.get("rider_key") or ride["id"],
        "riderName": ride.get("rider_name") or "",
        "checked": checked,
        "roster": roster,
    }
    _send("dispatch", url, token, payload, ride_id)


def _send(kind, url, token, payload, ride_id):
    problems = check_fields("intakeWebhook" if kind == "intake" else "dispatchWebhook", payload)
    if kind == "dispatch":
        for item in payload["roster"]:
            problems.extend(check_fields("rosterItem", item))
    if problems:
        message = " ".join(problems)
        update_ride(ride_id, error=message, crew_error=message, rider_message=message)
        print(f"{kind} webhook not sent for {ride_id}: {message}", flush=True)
        return
    row_id = begin_run(ride_id, kind)
    try:
        status, run, seconds = post_webhook(url, token, payload)
    except TimeoutError:
        note_ack(row_id, None, None, "no answer")
        update_ride(ride_id, crew_error=SLOW_ACK)
        print(f"{kind} webhook not acknowledged for {ride_id}", flush=True)
        return
    except Exception:
        note_ack(row_id, None, None, "not started")
        update_ride(ride_id, error=FAILED, crew_error=FAILED, rider_message=FAILED)
        print(f"{kind} webhook failed for {ride_id}", flush=True)
        return
    print(f"{kind} webhook {status} in {seconds:.1f}s run {run or '-'}", flush=True)
    column = "intake_run_id" if kind == "intake" else "dispatch_run_id"
    if status == 200:
        note_ack(row_id, run, seconds, "no answer")
        update_ride(ride_id, **{column: run})
    else:
        note_ack(row_id, run, seconds, "not started")
        message = "Grok did not start the run."
        update_ride(ride_id, error=message, crew_error=message, rider_message=message)
