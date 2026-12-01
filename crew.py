#!/usr/bin/env python3
"""Crew app. Port 8643. The board, the drivers, and both Grok callbacks."""

import json
import time
from http.server import ThreadingHTTPServer

from calls import fire_dispatch, spawn
from ledger import (
    get_callback,
    get_ride,
    init,
    list_drivers,
    list_rides,
    mark_callback,
    present,
    set_shift,
    update_ride,
)
from office import check_fields, env
from pricing import fare
from serve import Desk

HOST = "127.0.0.1"
TRANSITIONS = {
    "accept": ("assigned", "accepted", "accepted_at"),
    "start": ("accepted", "started", "started_at"),
    "complete": ("started", "completed", "completed_at"),
}


class Crew(Desk):
    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self):
        path = self.url_path()
        if self.public_request():
            self.public_get(path)
            return
        if path == "/api/health":
            self.send_json(200, {"ok": True, "role": "crew"})
            return
        if path == "/api/jobs":
            self.send_json(200, {"jobs": [present(ride) for ride in list_rides()], "drivers": list_drivers()})
            return
        if path.startswith("/api/jobs/"):
            ride = get_ride(path[len("/api/jobs/") :])
            if not ride:
                self.send_json(404, {"error": "Ride not found"})
                return
            self.send_json(200, present(ride))
            return
        if path == "/api/drivers":
            self.send_json(200, {"drivers": list_drivers()})
            return
        if path in {"", "/"}:
            self.serve_file("crew.html")
            return
        self.serve_file(path.lstrip("/"))

    def public_get(self, path):
        if path.startswith("/api/grok/intake/") or path.startswith("/api/grok/dispatch/"):
            self.send_json(405, {"error": "POST the answer to this callback."})
            return
        self.send_json(404, {"error": "Not found"})

    def do_POST(self):
        path = self.url_path()
        if self.public_request() and not (
            path.startswith("/api/grok/intake/") or path.startswith("/api/grok/dispatch/")
        ):
            self.send_json(404, {"error": "Not found"})
            return
        if path.startswith("/api/grok/intake/"):
            body, problem = self.read_json()
            if problem:
                self.send_json(*problem)
                return
            self.send_json(*apply_intake(path.rsplit("/", 1)[-1], body))
            return
        if path.startswith("/api/grok/dispatch/"):
            body, problem = self.read_json()
            if problem:
                self.send_json(*problem)
                return
            self.send_json(*apply_dispatch(path.rsplit("/", 1)[-1], body))
            return
        if self.public_request():
            self.send_json(404, {"error": "Not found"})
            return
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        if path.startswith("/api/drivers/"):
            self.send_json(*shift(path[len("/api/drivers/") :], body))
            return
        if path.startswith("/api/jobs/") and path.endswith("/retry"):
            ride_id = path[len("/api/jobs/") : -len("/retry")]
            self.send_json(*retry_dispatch(ride_id))
            return
        self.send_json(404, {"error": "Not found"})

    def do_PATCH(self):
        if self.public_request():
            self.send_json(404, {"error": "Not found"})
            return
        path = self.url_path()
        if not path.startswith("/api/jobs/"):
            self.send_json(404, {"error": "Not found"})
            return
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        self.send_json(*advance(path[len("/api/jobs/") :], body))


def reject(ride_id, message):
    update_ride(ride_id, error=message)
    return 400, {"error": message}


def canonical(body):
    return json.dumps(body, sort_keys=True, separators=(",", ":"))


def open_callback(token, kind, body):
    row = get_callback(token)
    if not row or row["kind"] != kind:
        return None, (403, {"error": "This callback token is unknown."})
    fresh = canonical(body)
    if row["state"] == "used":
        if row["accepted_json"] == fresh:
            ride = get_ride(row["ride_id"])
            return None, (200, present(ride))
        return None, (409, {"error": "This callback was already used."})
    if body.get("rideId") != row["ride_id"]:
        return None, (400, {"error": "rideId does not match this callback."})
    return row, None


def apply_intake(token, body):
    row, problem = open_callback(token, "intake", body)
    if problem:
        return problem
    problems = check_fields("intakeCallback", body)
    if problems:
        return reject(row["ride_id"], " ".join(problems))
    ride = get_ride(row["ride_id"])
    if ride["status"] != "booking":
        return 409, {"error": f"This ride is already {ride['status']}."}
    choice = body["routeChoice"]
    if choice == "scenic" and ride["unsafe_phrase"]:
        return reject(
            ride["id"],
            "This rider said they don't feel safe. The long way is refused. Send routeChoice direct.",
        )
    price = fare(ride["direct_minutes"], ride["scenic_extra"] if choice == "scenic" else 0)
    update_ride(
        ride["id"],
        status="boarded",
        route_choice=choice,
        urgent=1 if body["urgent"] else 0,
        driver_brief=body["driverBrief"].strip(),
        rider_line=body["riderLine"].strip(),
        price=price,
        boarded_at=time.time(),
        error=None,
    )
    mark_callback(token, canonical(body))
    spawn(fire_dispatch, ride["id"])
    return 200, present(get_ride(ride["id"]))


def apply_dispatch(token, body):
    row, problem = open_callback(token, "dispatch", body)
    if problem:
        return problem
    problems = check_fields("dispatchCallback", body)
    if problems:
        return reject(row["ride_id"], " ".join(problems))
    ride = get_ride(row["ride_id"])
    if ride["status"] not in {"boarded", "dispatching"}:
        return 409, {"error": f"This ride is already {ride['status']}."}
    minutes = body["pickupInMinutes"]
    if minutes < 0:
        return reject(ride["id"], "pickupInMinutes is in the past. Send minutes from now, zero or more.")
    name = body["driverName"].strip()
    roster = {driver["name"]: driver for driver in list_drivers()}
    driver = roster.get(name)
    if not driver:
        return reject(ride["id"], f"{name} is not on the roster. Pick a driver from the roster.")
    if driver["shift"] == "off":
        return reject(ride["id"], f"{name} is off shift. Pick a driver who is free.")
    if not driver["available"]:
        return reject(ride["id"], f"{name} is busy. Pick a free driver.")
    now = time.time()
    update_ride(
        ride["id"],
        status="assigned",
        driver_name=name,
        pickup_at=now + float(minutes) * 60,
        dispatch_reason=body["reason"].strip(),
        assigned_at=now,
        error=None,
    )
    mark_callback(token, canonical(body))
    return 200, present(get_ride(ride["id"]))


def shift(name, body):
    mode = body.get("shift")
    if mode not in {"free", "busy", "off"}:
        return 400, {"error": "shift must be free, busy, or off"}
    minutes = 0
    if mode == "busy":
        try:
            minutes = int(body.get("busyForMinutes"))
        except (TypeError, ValueError):
            return 400, {"error": "Say how many minutes the driver is busy"}
        if minutes <= 0:
            return 400, {"error": "Busy time has to be in the future"}
    driver = set_shift(name, mode, minutes)
    if not driver:
        return 404, {"error": "Driver not found"}
    return 200, driver


def retry_dispatch(ride_id):
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    view = present(ride)
    if ride["status"] not in {"boarded", "dispatching"} or not view["canRetry"]:
        return 409, {"error": "Dispatch is still within the wait"}
    spawn(fire_dispatch, ride_id)
    return 200, present(get_ride(ride_id))


def advance(ride_id, body):
    action = body.get("action")
    if action not in TRANSITIONS:
        return 400, {"error": "action must be accept, start, or complete"}
    need, nxt, stamp = TRANSITIONS[action]
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    if ride["status"] != need:
        return 409, {"error": f"Cannot {action} a ride that is {ride['status']}"}
    update_ride(ride_id, status=nxt, **{stamp: time.time()})
    return 200, present(get_ride(ride_id))


def main():
    init()
    port = int(env("CREW_PORT") or "8643")
    server = ThreadingHTTPServer((HOST, port), Crew)
    print(f"Crew app at http://{HOST}:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
