#!/usr/bin/env python3
"""Exercise the ride desk and the two Grok callbacks without a live Bot."""

import json
import math
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SEEN = {}
BANNED = {"line", "direct", "lat", "lng", "latitude", "longitude", "coordinates"}


class Stub(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        SEEN[self.path] = json.loads(self.rfile.read(length))
        raw = b'{"success":true,"runUuid":"test"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, fmt, *args):
        return


def call(method, url, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, json.load(resp)
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read().decode())


def banned(value):
    found = []
    if isinstance(value, dict):
        found.extend(key for key in value if key in BANNED)
        for item in value.values():
            found.extend(banned(item))
    elif isinstance(value, list):
        for item in value:
            found.extend(banned(item))
    return found


def wait_for(path, timeout=5):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if path in SEEN:
            return SEEN[path]
        time.sleep(0.05)
    raise SystemExit(f"Grok stub never received {path}")


def nearest(line, lat, lng):
    def hav(a, b):
        lat1, lng1 = map(math.radians, a)
        lat2, lng2 = map(math.radians, b)
        dlat, dlng = lat2 - lat1, lng2 - lng1
        h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
        return 2 * 6371000 * math.asin(math.sqrt(h))

    return min(hav((a, b), (lat, lng)) for a, b in line)


def main():
    routes = json.loads((ROOT / "route.json").read_text())
    north = routes["duderstadt"]["line"]
    for name, lat, lng in (
        ("arb", 42.28052, -83.72841),
        ("gallup", 42.27693, -83.70014),
        ("fuller", 42.28480, -83.71250),
    ):
        dist = nearest(north, lat, lng)
        if dist > 120:
            raise SystemExit(f"Duderstadt line misses {name} by {dist:.0f}m")

    stub = ThreadingHTTPServer(("127.0.0.1", 9877), Stub)
    stub.daemon_threads = True
    import threading
    threading.Thread(target=stub.serve_forever, daemon=True).start()

    env = os.environ.copy()
    env.update({
        "GROK_INTAKE_WEBHOOK_URL": "http://127.0.0.1:9877/intake",
        "GROK_INTAKE_BEARER": "test-intake",
        "GROK_DISPATCH_WEBHOOK_URL": "http://127.0.0.1:9877/dispatch",
        "GROK_DISPATCH_BEARER": "test-dispatch",
        "PUBLIC_BASE_URL": "http://127.0.0.1:8642",
    })
    server = subprocess.Popen(
        [sys.executable, "server.py"],
        cwd=ROOT,
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        deadline = time.time() + 5
        while time.time() < deadline:
            try:
                call("GET", "http://127.0.0.1:8642/route.json")
                break
            except Exception:
                time.sleep(0.1)
        else:
            raise SystemExit("desk did not start")

        status, missing = call("POST", "http://127.0.0.1:8642/api/rides", {})
        assert status == 400, missing

        status, ride = call("POST", "http://127.0.0.1:8642/api/rides", {
            "mood": "Calm",
            "destinationId": "duderstadt",
            "extraMinutes": 15,
            "talk": "Silence",
        })
        assert status == 201, ride
        assert ride["status"] == "booking"
        ride_id = ride["id"]
        intake = wait_for("/intake")
        assert banned(intake) == [], intake
        assert intake["callbackUrl"] == "http://127.0.0.1:8642/api/grok/intake"
        status, still = call("GET", f"http://127.0.0.1:8642/api/rides/{ride_id}")
        assert still["status"] == "booking", still
        assert still["brief"] is None

        status, bad = call("POST", "http://127.0.0.1:8642/api/grok/intake", {
            "action": "file_ride",
            "rideId": ride_id,
            "brief": "Leave Ross by the arb. Come back on Fuller to Duderstadt.",
        })
        assert status == 200, bad
        dispatch = wait_for("/dispatch")
        assert banned(dispatch) == [], dispatch
        assert dispatch["routeSummary"]["routeId"] == "duderstadt"
        assert "line" not in dispatch["routeSummary"]
        status, rejected = call("POST", "http://127.0.0.1:8642/api/grok/dispatch", {
            "rideId": ride_id,
            "routeId": "not-a-road",
            "driverName": "Maya",
            "brief": "no",
            "pickupTime": "6:22 PM",
            "line": [[0, 0], [1, 1]],
        })
        assert status == 400, rejected

        status, filed = call("POST", "http://127.0.0.1:8642/api/grok/dispatch", {
            "rideId": ride_id,
            "routeId": "duderstadt",
            "driverName": "Maya",
            "brief": "North Campus by the arb and Gallup, then Fuller.",
            "pickupTime": "6:22 PM",
            "line": [[42.0, -83.0]],
        })
        assert status == 200, filed
        assert filed["routeId"] == "duderstadt"
        assert filed["pickupTime"] == "6:22 PM"
        assert "line" not in filed
        for action, expect in (("accept", "accepted"), ("start", "started"), ("complete", "completed")):
            status, patched = call("PATCH", f"http://127.0.0.1:8642/api/rides/{ride_id}", {"action": action})
            assert status == 200 and patched["status"] == expect, patched

        SEEN.pop("/intake", None)
        status, unsafe = call("POST", "http://127.0.0.1:8642/api/rides", {
            "mood": "Restless",
            "destinationId": "gallup",
            "extraMinutes": 15,
            "talk": "I don't feel safe",
        })
        assert unsafe["unsafe"] is True and unsafe["extraMinutes"] == 0 and unsafe["rideType"] == "direct"
        wait_for("/intake")
        SEEN.pop("/dispatch", None)
        status, forced = call("POST", "http://127.0.0.1:8642/api/grok/intake", {
            "action": "file_ride",
            "rideId": unsafe["id"],
            "brief": "A scenic loop would be nice.",
            "extraMinutes": 15,
        })
        assert forced["rideType"] == "direct" and forced["extraMinutes"] == 0, forced
        sent = wait_for("/dispatch")
        assert sent["rideType"] == "direct" and sent["routeSummary"]["extraMinutes"] == 0
        assert sent["routeSummary"]["stops"] == ["Ross", "Gallup Park"]
        print("api ok")
    finally:
        server.terminate()
        server.wait(timeout=5)
        stub.shutdown()


if __name__ == "__main__":
    main()
