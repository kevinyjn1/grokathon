"""A pretend Grok, shared by the checks and practice mode.

Plan waits 12 seconds and dispatch waits 15, unless a flag says otherwise.
Zero means this step never answers. The sentences are the ones a rider would hear.
"""

import json
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from office import env, unsafe_phrase

PLAN_SECONDS = 12
DISPATCH_SECONDS = 15
TALKS = ("Silence", "A little", "Talk to me")
NOTES = (
    "Checking what the sky is doing.",
    "Seeing which roads are still light.",
    "Laying out a couple of ways through town.",
)


def delay_for(kind):
    raw = env("PRETEND_PLAN_SECONDS" if kind == "plan" else "PRETEND_DISPATCH_SECONDS")
    if raw == "":
        return PLAN_SECONDS if kind == "plan" else DISPATCH_SECONDS
    return float(raw)


def build_plan(body, hour=None):
    # A typed mood is not a tapped one, so the first run asks. The reply is the second run.
    if body.get("asked"):
        mood = body.get("replied") or body.get("mood") or "Quiet"
    else:
        mood = body.get("mood") or ""
        if not str(mood).strip():
            return {
                "rideId": body["rideId"],
                "answer": "ask",
                "question": "What do you want from the ride tonight?",
                "replies": ["Quiet", "Somewhere green", "Just arrive"],
            }
    note = body.get("note") or ""
    talk = body.get("talk") if body.get("talk") in TALKS else "Silence"
    spare = body.get("spareMinutes")
    spare = int(spare) if isinstance(spare, (int, float)) and not isinstance(spare, bool) else 0
    spare = max(0, min(120, spare))
    if unsafe_phrase(str(mood), str(body.get("talk") or ""), str(note)):
        return _direct(body, spare, mood, talk, urgent=True)
    places = _scenic_pool(body.get("places") or [], spare)
    options = [_direct_option()]
    lit = next((p for p in places if p.get("afterDark") == "lit"), None)
    scenic = [p for p in places if not lit or p["id"] != lit["id"]]
    if scenic:
        via = [scenic[0]["id"]]
        if len(scenic) > 1:
            via.append(scenic[1]["id"])
        names = " and ".join(item["name"] for item in scenic[: len(via)])
        options.append(
            {
                "name": "The long way",
                "via": via,
                "pitch": f"Out past {names}, then on to the door.",
            }
        )
    if lit:
        options.append(
            {
                "name": "The lit street",
                "via": [lit["id"]],
                "pitch": f"Past {lit['name']}, where the lights are still on.",
            }
        )
    if hour is None:
        hour = time.localtime().tm_hour
    after_dark = hour >= 19 or hour < 6
    recommend = "Straight there"
    if after_dark and lit:
        recommend = "The lit street"
    elif len(options) > 1:
        recommend = options[-1]["name"]
    remembered = ""
    if body.get("pastRides"):
        remembered = "You've taken a longer road here before, so I'm keeping that in mind."
    return {
        "rideId": body["rideId"],
        "answer": "options",
        "understood": {"spareMinutes": spare, "mood": str(mood), "talk": talk},
        "options": options[:3],
        "recommend": recommend,
        "reason": "This is the one I would take with the time you have and the way tonight feels.",
        "checked": [
            {
                "fact": "Dry for the next hour (practice)",
                "source": "https://api.weather.gov/gridpoints/DTX/43,29/forecast/hourly",
            },
            {
                "fact": "No weather alert on campus (practice)",
                "source": "https://api.weather.gov/alerts/active?point=42.2780,-83.7382",
            },
        ],
        "remembered": remembered,
        "urgent": False,
    }


def _minutes(place):
    value = place.get("detourMinutes") if isinstance(place, dict) else 0
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return 0
    return int(value)


def _scenic_pool(places, spare):
    """Places the message listed, preferring a detour of 4 to 12 minutes."""
    listed = []
    for place in places:
        if not isinstance(place, dict):
            continue
        place_id = place.get("id")
        if not isinstance(place_id, str) or not place_id:
            continue
        if _minutes(place) > spare + 2:
            continue
        listed.append(place)
    band = [place for place in listed if 4 <= _minutes(place) <= 12]
    if band:
        band.sort(key=lambda place: abs(_minutes(place) - 8))
        return band
    longer = [place for place in listed if _minutes(place) >= 3]
    longer.sort(key=_minutes)
    return longer


def _direct_option():
    return {
        "name": "Straight there",
        "via": [],
        "pitch": "Straight to the door, with the town going by the window.",
    }


def _direct(body, spare, mood, talk, urgent):
    return {
        "rideId": body["rideId"],
        "answer": "options",
        "understood": {"spareMinutes": spare, "mood": str(mood), "talk": talk},
        "options": [_direct_option()],
        "recommend": "Straight there",
        "reason": "The direct drive is the one that fits, and I don't want to add a stop.",
        "checked": [
            {
                "fact": "Keeping this one simple (practice)",
                "source": "https://api.weather.gov/gridpoints/DTX/43,29/forecast/hourly",
            }
        ],
        "remembered": "",
        "urgent": urgent,
    }


def build_dispatch(body):
    roster = body.get("roster") or []
    free = [item for item in roster if item.get("available")]
    if not free:
        return {
            "rideId": body["rideId"],
            "answer": "hold",
            "driverName": None,
            "pickupInMinutes": None,
            "reason": "Nobody is free.",
            "riderLine": "We're still finding a driver. You won't be left without one.",
            "driverBrief": None,
        }
    talk = body.get("talk")
    wanted = {"Silence": "Maya", "A little": "Jonah", "Talk to me": "Priya"}.get(talk)
    match = next((item for item in free if item["name"] == wanted), None)
    ride_minutes = ((body.get("option") or {}).get("minutes")) or 0
    usable = []
    for item in free:
        ends = item.get("shiftEndsInMinutes")
        if isinstance(ends, (int, float)) and ends < item.get("minutesAway", 0) + ride_minutes:
            continue
        usable.append(item)
    pool = usable or free
    if match and match in pool:
        driver = match
    elif match and match in free and not usable:
        driver = match
    else:
        driver = sorted(pool, key=lambda item: (item.get("minutesAway") or 0, item.get("ridesTonight") or 0))[0]
    option = (body.get("option") or {}).get("name") or "this ride"
    return {
        "rideId": body["rideId"],
        "answer": "assign",
        "driverName": driver["name"],
        "pickupInMinutes": driver["minutesAway"],
        "reason": f"{driver['name']} matches the way you want to ride, and the shift covers the drive.",
        "riderLine": f"{driver['name']} is on the way.",
        "driverBrief": (
            f"The rider chose {option}. They would like {talk or 'a quiet car'}. "
            f"You know {driver.get('knows') or 'these streets'}."
        ),
    }


def _post(url, payload):
    data = json.dumps(payload).encode()
    request = urllib.request.Request(url, data=data, method="POST")
    request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(request, timeout=5) as response:
            response.read()
    except Exception:
        return


def answer_later(kind, body):
    seconds = delay_for(kind)
    if seconds == 0:
        return
    note_url = body.get("noteUrl")
    if note_url:
        gap = seconds / 4
        for line in NOTES:
            time.sleep(gap)
            _post(note_url, {"rideId": body.get("rideId"), "note": line})
        time.sleep(gap)
    else:
        time.sleep(seconds)
    if kind == "plan":
        _post(body["callbackUrl"], build_plan(body))
    else:
        _post(body["callbackUrl"], build_dispatch(body))


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw or b"{}")
        except json.JSONDecodeError:
            body = {}
        kind = "dispatch" if self.path.rstrip("/").endswith("dispatch") else "plan"
        raw_ok = b'{"success":true,"runUuid":"practice-run"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw_ok)))
        self.end_headers()
        self.wfile.write(raw_ok)
        threading.Thread(target=answer_later, args=(kind, body), daemon=True).start()

    def log_message(self, fmt, *args):
        return


def serve(port):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Pretend Grok at http://127.0.0.1:{port}", flush=True)
    server.serve_forever()
