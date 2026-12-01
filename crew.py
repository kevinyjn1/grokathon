#!/usr/bin/env python3
"""Crew app. Port 8643. The board, the drivers, and both Grok callbacks."""

import json
import threading
import time
from http.server import ThreadingHTTPServer

from calls import fire_dispatch, spawn
from ledger import (
    claim_retry,
    connect,
    get_ride,
    init,
    list_drivers,
    list_rides,
    oldest_held,
    present,
    set_shift,
    update_ride,
)
from office import check_fields, env, minute_problem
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
        if path == "/api/health":
            port = env("CUSTOMER_PORT") or "8642"
            self.send_json(200, {"ok": True, "role": "crew", "customer": f"http://127.0.0.1:{port}"})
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

    def do_POST(self):
        path = self.url_path()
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
        path = self.url_path()
        if not path.startswith("/api/jobs/"):
            self.send_json(404, {"error": "Not found"})
            return
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        self.send_json(*advance(path[len("/api/jobs/") :], body))


def reject(ride_id, message, rider="Something in the answer needs another try."):
    update_ride(ride_id, error=rider, crew_error=message, rider_message=rider)
    print(f"rejected {ride_id}: {message}", flush=True)
    return 400, {"error": message}


def canonical(body):
    return json.dumps(body, sort_keys=True, separators=(",", ":"))


def saved_answer(token, fresh):
    with connect() as conn:
        row = conn.execute("SELECT * FROM callbacks WHERE token = ?", (token,)).fetchone()
    if row and row["state"] == "used" and row["accepted_json"] == fresh:
        return 200, present(get_ride(row["ride_id"]))
    return 409, {"error": "This callback was already used."}


def callback_gate(row, kind, body, fresh):
    if not row or row["kind"] != kind:
        return 403, {"error": "This callback token is unknown."}
    if row["state"] == "used":
        if row["accepted_json"] == fresh:
            return 200, present(get_ride(row["ride_id"]))
        return 409, {"error": "This callback was already used."}
    if body.get("rideId") != row["ride_id"]:
        return 400, {"error": "rideId does not match this callback."}
    return None


def claim(conn, token, ride_id, kind, fresh):
    won = conn.execute(
        "UPDATE callbacks SET state = 'used', accepted_json = ? WHERE token = ? AND state = 'open'",
        (fresh, token),
    ).rowcount
    if won != 1:
        return False
    conn.execute(
        "UPDATE callbacks SET state = 'used', accepted_json = ? WHERE ride_id = ? AND kind = ? AND state = 'open'",
        (fresh, ride_id, kind),
    )
    return True


def apply_intake(token, body):
    fresh = canonical(body)
    problems = check_fields("intakeCallback", body)
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM callbacks WHERE token = ?", (token,)).fetchone()
        early = callback_gate(row, "intake", body, fresh)
        if early:
            conn.rollback()
            return early
        if problems:
            conn.rollback()
            return reject(row["ride_id"], " ".join(problems))
        ride = dict(conn.execute("SELECT * FROM rides WHERE id = ?", (row["ride_id"],)).fetchone())
        if ride["status"] != "booking":
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        choice = body["routeChoice"]
        if choice == "scenic" and ride["unsafe_phrase"]:
            conn.rollback()
            return reject(
                ride["id"],
                "This rider said they don't feel safe. The long way is refused. Send routeChoice direct.",
                "The long way is not available for this ride.",
            )
        if not claim(conn, token, ride["id"], "intake", fresh):
            conn.rollback()
            return saved_answer(token, fresh)
        price = fare(ride["direct_minutes"], ride["scenic_extra"] if choice == "scenic" else 0)
        wrote = conn.execute(
            """
            UPDATE rides
            SET status = 'boarded', route_choice = ?, urgent = ?, driver_brief = ?, rider_line = ?,
                price = ?, boarded_at = ?, error = NULL, crew_error = NULL, rider_message = NULL
            WHERE id = ? AND status = 'booking'
            """,
            (
                choice,
                1 if body["urgent"] else 0,
                body["driverBrief"].strip(),
                body["riderLine"].strip(),
                price,
                time.time(),
                ride["id"],
            ),
        ).rowcount
        if wrote != 1:
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        conn.commit()
    finally:
        conn.close()
    spawn(fire_dispatch, ride["id"])
    return 200, present(get_ride(ride["id"]))


def apply_dispatch(token, body):
    fresh = canonical(body)
    problems = check_fields("dispatchCallback", body)
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM callbacks WHERE token = ?", (token,)).fetchone()
        early = callback_gate(row, "dispatch", body, fresh)
        if early:
            conn.rollback()
            return early
        if problems:
            conn.rollback()
            return reject(row["ride_id"], " ".join(problems))
        ride = dict(conn.execute("SELECT * FROM rides WHERE id = ?", (row["ride_id"],)).fetchone())
        if ride["status"] not in {"boarded", "dispatching"}:
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        if body.get("answer") == "hold":
            reason = body.get("reason") if isinstance(body.get("reason"), str) else ""
            if not reason.strip():
                conn.rollback()
                return reject(ride["id"], "reason must be text.", "The answer needs a correction.")
            if not claim(conn, token, ride["id"], "dispatch", fresh):
                conn.rollback()
                return saved_answer(token, fresh)
            wrote = conn.execute(
                """
                UPDATE rides
                SET status = 'holding', driver_name = NULL, pickup_at = NULL, dispatch_reason = ?,
                    error = NULL, crew_error = NULL, rider_message = NULL
                WHERE id = ? AND status IN ('boarded', 'dispatching')
                """,
                (reason.strip(), ride["id"]),
            ).rowcount
            if wrote != 1:
                conn.rollback()
                return 409, {"error": f"This ride is already {ride['status']}."}
            conn.commit()
            return 200, present(get_ride(ride["id"]))
        minutes, problem = minute_problem(body.get("pickupInMinutes"))
        if problem:
            conn.rollback()
            rider = "The pickup time is in the past." if "past" in problem else "The pickup time did not work."
            return reject(ride["id"], problem, rider)
        name = body.get("driverName")
        if not isinstance(name, str) or not name.strip():
            conn.rollback()
            return reject(ride["id"], "driverName must be text.", "The answer needs a correction.")
        name = name.strip()
        driver = conn.execute("SELECT * FROM drivers WHERE name = ?", (name,)).fetchone()
        if not driver:
            conn.rollback()
            return reject(ride["id"], f"{name} is not on the roster. Pick a driver from the roster.", "We are still choosing a driver.")
        now = time.time()
        away = driver["minutes_away"] or 0
        if minutes < away:
            conn.rollback()
            return reject(
                ride["id"],
                f"pickupInMinutes is sooner than {name} can arrive. {name} is {away} minutes away.",
                "The pickup time is sooner than that driver can arrive.",
            )
        shift = driver["shift"]
        if shift == "busy" and driver["busy_until"] is not None and driver["busy_until"] <= now:
            shift = "free"
        if shift == "off":
            conn.rollback()
            return reject(ride["id"], f"{name} is off shift. Pick a driver who is free.", "That driver is off shift.")
        busy = conn.execute(
            """
            SELECT id FROM rides
            WHERE driver_name = ? AND status IN ('assigned', 'accepted', 'started')
            """,
            (name,),
        ).fetchone()
        if busy or shift != "free":
            conn.rollback()
            return reject(ride["id"], f"{name} is busy. Pick a free driver.", "That driver is not free.")
        if not claim(conn, token, ride["id"], "dispatch", fresh):
            conn.rollback()
            return saved_answer(token, fresh)
        wrote = conn.execute(
            """
            UPDATE rides
            SET status = 'assigned', driver_name = ?, pickup_at = ?, dispatch_reason = ?,
                assigned_at = ?, error = NULL, crew_error = NULL, rider_message = NULL
            WHERE id = ? AND status IN ('boarded', 'dispatching')
            """,
            (name, now + minutes * 60, body["reason"].strip(), now, ride["id"]),
        ).rowcount
        if wrote != 1:
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        conn.commit()
    finally:
        conn.close()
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
    if mode == "free":
        release_held()
    return 200, driver


def release_held():
    ride_id = oldest_held()
    if ride_id:
        spawn(fire_dispatch, ride_id)


def retry_dispatch(ride_id):
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    view = present(ride)
    if ride["status"] not in {"boarded", "dispatching"} or not view["canRetry"]:
        return 409, {"error": "Dispatch is still within the wait"}
    if not claim_retry(ride_id):
        return 200, present(get_ride(ride_id))
    spawn(fire_dispatch, ride_id)
    return 200, present(get_ride(ride_id))


def advance(ride_id, body):
    action = body.get("action")
    if action not in TRANSITIONS:
        return 400, {"error": "action must be accept, start, or complete"}
    need, nxt, stamp = TRANSITIONS[action]
    if not get_ride(ride_id):
        return 404, {"error": "Ride not found"}
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        wrote = conn.execute(
            f"UPDATE rides SET status = ?, {stamp} = ? WHERE id = ? AND status = ?",
            (nxt, time.time(), ride_id, need),
        ).rowcount
        conn.commit()
    finally:
        conn.close()
    if wrote == 1 and action == "complete":
        release_held()
    return 200, present(get_ride(ride_id))


class Gate(Desk):
    """The only server the tunnel may point at. Callbacks, and nothing else."""

    def do_GET(self):
        self.answer("GET")

    def do_POST(self):
        self.answer("POST")

    def do_PATCH(self):
        self.send_json(404, {"error": "Not found"})

    def do_OPTIONS(self):
        self.send_json(404, {"error": "Not found"})

    def answer(self, method):
        path = self.url_path()
        if path.startswith("/api/grok/intake/"):
            kind = "intake"
        elif path.startswith("/api/grok/dispatch/"):
            kind = "dispatch"
        else:
            self.send_json(404, {"error": "Not found"})
            return
        if method != "POST":
            self.send_json(405, {"error": "POST the answer to this callback."})
            return
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        token = path.rsplit("/", 1)[-1]
        if kind == "intake":
            self.send_json(*apply_intake(token, body))
            return
        self.send_json(*apply_dispatch(token, body))


def main():
    init()
    port = int(env("CREW_PORT") or "8643")
    public_port = int(env("CREW_PUBLIC_PORT") or "8644")
    server = ThreadingHTTPServer((HOST, port), Crew)
    gate = ThreadingHTTPServer((HOST, public_port), Gate)
    threading.Thread(target=gate.serve_forever, daemon=True).start()
    print(f"Crew app at http://{HOST}:{port}", flush=True)
    print(f"Grok callbacks at http://{HOST}:{public_port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
