#!/usr/bin/env python3
"""The Long Way desk.

Customer backend: POST /api/rides
Driver backend: PATCH /api/rides/:id
Both phones: GET /api/rides/:id
Grok callbacks: POST /api/grok/intake and POST /api/grok/dispatch

A 200 from a Grok webhook only means the run started. The phones poll
until the callback lands.
"""

import json
import os
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"
PORT = 8642
PICKUP = "Ross"
DRIVER = "Maya"
FARE = 14
PICKUP_TIME = "6:22 PM"
UNSAFE_PHRASE = "i don't feel safe"

LOCK = threading.Lock()
RIDES = {}
ROUTES = {}

BANNED_KEYS = {
    "line",
    "direct",
    "coordinates",
    "lat",
    "lng",
    "latitude",
    "longitude",
}
TRANSITIONS = {
    "accept": ("dispatched", "accepted"),
    "start": ("accepted", "started"),
    "complete": ("started", "completed"),
}
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".txt": "text/plain; charset=utf-8",
}


def load_env():
    path = ROOT / ".env"
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def env(name):
    return os.environ.get(name, "").strip()


def load_routes():
    data = json.loads((ROOT / "route.json").read_text())
    required = (
        "label",
        "line",
        "direct",
        "stops",
        "minutes",
        "directMinutes",
        "extraMinutes",
    )
    for key, route in data.items():
        missing = [field for field in required if field not in route]
        if missing:
            raise SystemExit(f"route.json {key} missing {', '.join(missing)}")
    return data


def load_saved():
    path = ROOT / "data" / "rides.json"
    if not path.exists():
        return
    try:
        saved = json.loads(path.read_text())
    except json.JSONDecodeError:
        print("data/rides.json is unreadable, starting empty")
        return
    if isinstance(saved, dict):
        RIDES.update(saved)


def save():
    folder = ROOT / "data"
    folder.mkdir(exist_ok=True)
    tmp = folder / "rides.tmp"
    tmp.write_text(json.dumps(RIDES, indent=2))
    tmp.replace(folder / "rides.json")


def is_unsafe(*parts):
    text = " ".join(parts).lower().replace("\u2019", "'")
    return UNSAFE_PHRASE in text or "i dont feel safe" in text


def ride_public(ride):
    keys = (
        "id",
        "status",
        "mood",
        "destinationId",
        "destination",
        "talk",
        "extraMinutes",
        "requestedExtraMinutes",
        "rideType",
        "unsafe",
        "brief",
        "driverName",
        "pickupTime",
        "routeId",
        "pickup",
        "fare",
        "error",
    )
    return {key: ride.get(key) for key in keys}


def summary(route_id, ride_type):
    route = ROUTES[route_id]
    if ride_type == "direct":
        return {
            "routeId": route_id,
            "label": route["label"],
            "stops": [PICKUP, route["label"]],
            "minutes": route["directMinutes"],
            "directMinutes": route["directMinutes"],
            "extraMinutes": 0,
            "rideType": "direct",
        }
    return {
        "routeId": route_id,
        "label": route["label"],
        "stops": route["stops"],
        "minutes": route["minutes"],
        "directMinutes": route["directMinutes"],
        "extraMinutes": route["extraMinutes"],
        "rideType": "scenic",
    }


def catalog():
    return [{"routeId": key, "label": route["label"]} for key, route in ROUTES.items()]


def reject_coordinates(value):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in BANNED_KEYS:
                raise RuntimeError(f"refusing to send {key} to Grok")
            reject_coordinates(item)
    elif isinstance(value, list):
        for item in value:
            reject_coordinates(item)


def post_json(url, token, payload):
    reject_coordinates(payload)
    body = json.dumps(payload).encode()
    request = urllib.request.Request(url, data=body, method="POST")
    request.add_header("Content-Type", "application/json")
    request.add_header("Authorization", f"Bearer {token}")
    request.add_header("User-Agent", "the-long-way/1.0")
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.status, response.read().decode()[:400]
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode()[:400]


def set_error(ride_id, message):
    with LOCK:
        ride = RIDES.get(ride_id)
        if not ride or ride["status"] in {"dispatched", "accepted", "started", "completed"}:
            return
        ride["status"] = "error"
        ride["error"] = message
        save()


def start_intake(ride_id):
    url = env("GROK_INTAKE_WEBHOOK_URL")
    token = env("GROK_INTAKE_BEARER")
    base = env("PUBLIC_BASE_URL").rstrip("/")
    if not url or not token:
        set_error(ride_id, "The intake routine URL and bearer key are not set.")
        return
    if not base:
        set_error(ride_id, "PUBLIC_BASE_URL is not set, so Grok has nowhere to call back.")
        return
    with LOCK:
        ride = RIDES[ride_id]
        payload = {
            "rideId": ride["id"],
            "callbackUrl": f"{base}/api/grok/intake",
            "mood": ride["mood"],
            "destination": ride["destination"],
            "destinationId": ride["destinationId"],
            "talk": ride["talk"],
            "extraMinutes": ride["requestedExtraMinutes"],
            "pickup": PICKUP,
            "fare": FARE,
        }
    if not base.startswith("https://"):
        print("PUBLIC_BASE_URL is not https. Grok Bot in the cloud cannot reach it.")
    print(f"intake webhook for {ride_id} at {time.time():.3f}")
    started = time.monotonic()
    status, raw = post_json(url, token, payload)
    print(f"intake webhook {status} in {time.monotonic() - started:.1f}s body {raw}")
    if status != 200:
        set_error(ride_id, "Grok did not start the intake run.")


def start_dispatch(ride_id):
    url = env("GROK_DISPATCH_WEBHOOK_URL")
    token = env("GROK_DISPATCH_BEARER")
    base = env("PUBLIC_BASE_URL").rstrip("/")
    if not url or not token:
        set_error(ride_id, "The dispatch routine URL and bearer key are not set.")
        return
    if not base:
        set_error(ride_id, "PUBLIC_BASE_URL is not set, so Grok has nowhere to call back.")
        return
    with LOCK:
        ride = dict(RIDES[ride_id])
    route_id = ride["destinationId"]
    payload = {
        "rideId": ride["id"],
        "callbackUrl": f"{base}/api/grok/dispatch",
        "mood": ride["mood"],
        "destination": ride["destination"],
        "talk": ride["talk"],
        "extraMinutes": ride["extraMinutes"],
        "rideType": ride["rideType"],
        "brief": ride.get("brief") or "",
        "action": "urgent" if ride["rideType"] == "direct" else "file_ride",
        "routeId": route_id,
        "routeSummary": summary(route_id, ride["rideType"]),
        "routeCatalog": catalog(),
        "scheduledPickupTime": PICKUP_TIME,
        "driverName": DRIVER,
        "pickup": PICKUP,
        "fare": FARE,
    }
    print(f"dispatch webhook for {ride_id}")
    status, _raw = post_json(url, token, payload)
    print(f"dispatch webhook {status}")
    if status != 200:
        set_error(ride_id, "Grok did not start the dispatch run.")


def spawn(fn, ride_id):
    def guard():
        try:
            fn(ride_id)
        except Exception as exc:
            print(f"grok call failed for {ride_id}: {exc}")
            set_error(ride_id, "The call to Grok failed before a run started.")

    threading.Thread(target=guard, daemon=True).start()


def create_ride(body):
    dest = body.get("destinationId")
    if dest not in ROUTES:
        return 400, {"error": "Pick a drop-off from the list"}
    mood = body.get("mood")
    talk = body.get("talk")
    if not isinstance(mood, str) or not mood.strip():
        return 400, {"error": "Say how you feel"}
    if not isinstance(talk, str) or not talk.strip():
        return 400, {"error": "Say whether you want to talk"}
    try:
        extra = int(body.get("extraMinutes"))
    except (TypeError, ValueError):
        return 400, {"error": "Extra minutes should be a number"}
    if extra < 0 or extra > 180:
        return 400, {"error": "Extra minutes should be between 0 and 180"}
    mood = mood.strip()[:500]
    talk = talk.strip()[:500]
    unsafe = is_unsafe(mood, talk)
    ride = {
        "id": "ride_" + secrets.token_hex(4),
        "status": "booking",
        "mood": mood,
        "destinationId": dest,
        "destination": ROUTES[dest]["label"],
        "talk": talk,
        "requestedExtraMinutes": extra,
        "extraMinutes": 0 if unsafe else extra,
        "rideType": "direct" if unsafe else "scenic",
        "unsafe": unsafe,
        "brief": None,
        "driverName": None,
        "pickupTime": None,
        "routeId": None,
        "pickup": PICKUP,
        "fare": FARE,
        "error": None,
    }
    with LOCK:
        RIDES[ride["id"]] = ride
        save()
    spawn(start_intake, ride["id"])
    return 201, ride_public(ride)


def apply_intake(body):
    ride_id = body.get("rideId")
    action = str(body.get("action", "")).strip().lower()
    print(f"intake callback {ride_id} action {action} at {time.time():.3f}")
    if action not in {"file_ride", "urgent"}:
        return 400, {"error": "action must be file_ride or urgent"}
    launch = False
    with LOCK:
        ride = RIDES.get(ride_id)
        if not ride:
            return 404, {"error": "Ride not found"}
        if ride["status"] != "booking":
            return 200, ride_public(ride)
        if action == "urgent" or ride["unsafe"]:
            ride["rideType"] = "direct"
            ride["extraMinutes"] = 0
            ride["unsafe"] = True
        else:
            ride["rideType"] = "scenic"
            try:
                ride["extraMinutes"] = max(0, int(body.get("extraMinutes", ride["requestedExtraMinutes"])))
            except (TypeError, ValueError):
                ride["extraMinutes"] = ride["requestedExtraMinutes"]
        brief = body.get("brief")
        if isinstance(brief, str) and brief.strip():
            ride["brief"] = brief.strip()
        ride["status"] = "filed"
        ride["error"] = None
        save()
        launch = True
        public = ride_public(ride)
    if launch:
        spawn(start_dispatch, ride_id)
    return 200, public


def apply_dispatch(body):
    ride_id = body.get("rideId")
    route_id = body.get("routeId")
    if route_id not in ROUTES:
        return 400, {"error": "routeId is not in route.json"}
    driver = body.get("driverName")
    brief = body.get("brief")
    pickup_time = body.get("pickupTime")
    if not all(isinstance(value, str) and value.strip() for value in (driver, brief, pickup_time)):
        return 400, {"error": "driverName, brief, and pickupTime are required"}
    with LOCK:
        ride = RIDES.get(ride_id)
        if not ride:
            return 404, {"error": "Ride not found"}
        if ride["status"] in {"dispatched", "accepted", "started", "completed"}:
            return 200, ride_public(ride)
        if ride["status"] != "filed":
            return 409, {"error": "Ride is not filed yet"}
        ride["routeId"] = route_id
        ride["driverName"] = driver.strip()
        ride["brief"] = brief.strip()
        ride["pickupTime"] = pickup_time.strip()
        ride["status"] = "dispatched"
        ride["error"] = None
        save()
        return 200, ride_public(ride)


def patch_ride(ride_id, body):
    action = body.get("action")
    if action not in TRANSITIONS:
        return 400, {"error": "action must be accept, start, or complete"}
    need, nxt = TRANSITIONS[action]
    with LOCK:
        ride = RIDES.get(ride_id)
        if not ride:
            return 404, {"error": "Ride not found"}
        if ride["status"] != need:
            return 409, {"error": f"Cannot {action} a ride that is {ride['status']}"}
        ride["status"] = nxt
        save()
        return 200, ride_public(ride)


class Desk(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f"{self.address_string()} {fmt % args}")

    def send_json(self, code, obj):
        raw = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length > 100_000:
            return None, (413, {"error": "Body is too large"})
        raw = self.rfile.read(length) if length else b""
        if not raw:
            return None, (400, {"error": "Expected a JSON body"})
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            return None, (400, {"error": "Expected JSON"})
        if not isinstance(body, dict):
            return None, (400, {"error": "Expected a JSON object"})
        return body, None

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path.startswith("/api/rides/"):
            ride_id = path[len("/api/rides/") :]
            with LOCK:
                ride = RIDES.get(ride_id)
                public = ride_public(ride) if ride else None
            if not public:
                self.send_json(404, {"error": "Ride not found"})
                return
            self.send_json(200, public)
            return
        self.serve_static(path)

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        if path == "/api/rides":
            self.send_json(*create_ride(body))
            return
        if path == "/api/grok/intake":
            self.send_json(*apply_intake(body))
            return
        if path == "/api/grok/dispatch":
            self.send_json(*apply_dispatch(body))
            return
        self.send_json(404, {"error": "Not found"})

    def do_PATCH(self):
        path = urllib.parse.urlparse(self.path).path
        if not path.startswith("/api/rides/"):
            self.send_json(404, {"error": "Not found"})
            return
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        ride_id = path[len("/api/rides/") :]
        self.send_json(*patch_ride(ride_id, body))

    def serve_static(self, path):
        rel = "index.html" if path in {"", "/"} else path.lstrip("/")
        if rel.startswith(".") or rel.startswith("data/") or "/." in rel:
            self.send_error(404)
            return
        full = (ROOT / rel).resolve()
        if not full.is_relative_to(ROOT) or not full.is_file() or full.name.startswith("."):
            self.send_error(404)
            return
        data = full.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(full.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main():
    load_env()
    global ROUTES
    ROUTES = load_routes()
    load_saved()
    base = env("PUBLIC_BASE_URL")
    if base and not base.startswith("https://"):
        print("PUBLIC_BASE_URL is not https. Grok Bot in the cloud cannot call it back.")
    server = ThreadingHTTPServer((HOST, PORT), Desk)
    print(f"The Long Way at http://{HOST}:{PORT}")
    server.serve_forever()


if __name__ == "__main__":
    main()
