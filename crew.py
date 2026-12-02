#!/usr/bin/env python3
"""Crew app. Port 8643. The board, the drivers, and both Grok callbacks."""

import json
import os
import re
import threading
import time
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

from calls import fire_dispatch, fire_intake_for, spawn
from ledger import (
    claim_oldest_held,
    claim_retry,
    connect,
    drivers_available,
    expire_busy,
    add_note,
    get_callback,
    get_ride,
    init,
    list_drivers,
    list_rides,
    note_answer,
    present,
    save_tunnel,
    set_shift,
    take_queued,
    tunnel_blocks,
    tunnel_row,
    tunnel_view,
    update_ride,
)
from office import check_fields, env, load_routes, minute_problem, refusal
from pricing import fare
from serve import Desk

OFFICE = "The office is sorting out your ride."
CALLBACK_PATH = re.compile(r"^/api/grok/(intake|dispatch|note)/([A-Za-z0-9_-]{20,40})$")
_HEAL = {"lock": threading.Lock(), "not_before": 0.0, "hold": False}

HOST = "127.0.0.1"
TRANSITIONS = {
    "accept": ("assigned", "accepted", "accepted_at"),
    "start": ("accepted", "started", "started_at"),
    "complete": ("started", "completed", "completed_at"),
}


def job_view(ride):
    """A booked ride for the board. Planning rides stay off it. The path is for the driver's map."""
    if ride["status"] in {"planning", "asking", "choosing"}:
        return None
    from routing import route_leg, route_via

    body = present(ride, crew=True)
    if ride.get("pickup_lat") is None or ride.get("dest_lat") is None:
        return body
    origin = (ride["pickup_lat"], ride["pickup_lng"])
    dest = (ride["dest_lat"], ride["dest_lng"])
    body["pickupPoint"] = {"lat": origin[0], "lng": origin[1]}
    body["destinationPoint"] = {"lat": dest[0], "lng": dest[1]}
    from plan import route_points

    chosen = body.get("chosen")
    option = next((item for item in body.get("options") or [] if item.get("name") == chosen), None)
    vias = route_points(option or {})
    routed = route_via(origin, vias, dest) if vias else route_leg(origin, dest)
    line = (routed or {}).get("line") or []
    body["path"] = [{"lat": lat, "lng": lng} for lat, lng in line]
    return body


class Crew(Desk):
    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self):
        path = self.url_path()
        if path == "/api/health":
            self.send_json(
                200,
                {
                    "ok": True,
                    "role": "crew",
                    "customer": self.other_base("customer"),
                    "tunnel": tunnel_view(),
                    "practice": env("PRACTICE") == "1",
                },
            )
            return
        if path == "/api/config":
            from places import desk_config

            self.send_json(200, desk_config())
            return
        if path == "/api/jobs":
            jobs = [job for job in (job_view(ride) for ride in list_rides()) if job]
            self.send_json(200, {"jobs": jobs, "drivers": list_drivers()})
            return
        if path.startswith("/api/jobs/"):
            ride = get_ride(path[len("/api/jobs/") :])
            if not ride:
                self.send_json(404, {"error": "Ride not found"})
                return
            self.send_json(200, job_view(ride) or present(ride, crew=True))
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
        if path == "/api/tts":
            self.handle_tts(body)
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


def refuse_or_direct(ride, message):
    """A second refused route becomes the direct drive, so the rider is not stranded."""
    from ledger import connect

    with connect() as conn:
        prior = conn.execute(
            """
            SELECT COUNT(*) AS n FROM runs
            WHERE ride = ? AND kind = 'intake' AND outcome LIKE 'refused:%'
            """,
            (ride["id"],),
        ).fetchone()["n"]
    route_refusal = "turn around" in message or "direct drive under another name" in message
    if prior >= 1 and route_refusal:
        direct = {
            "name": "Straight there",
            "pitch": "Straight to the door, with the town going by the window.",
            "via": [],
            "places": [],
            "minutes": ride["direct_minutes"],
            "extraMinutes": 0,
            "price": ride["direct_price"],
            "line": f"{ride['direct_minutes']} minutes",
        }
        reason = "I can only offer the direct drive right now."
        blob = json.dumps({"options": [direct], "recommend": direct["name"], "reason": reason})
        update_ride(
            ride["id"],
            status="choosing",
            options_json=blob,
            rider_line=reason,
            error=None,
            crew_error=None,
            rider_message=None,
        )
        note_answer(ride["id"], "intake", "direct")
        return 200, present(get_ride(ride["id"]))
    return reject(ride["id"], message, kind="intake")


def reject(ride_id, message, rider=OFFICE, kind="dispatch"):
    update_ride(ride_id, error=rider, crew_error=message, rider_message=rider)
    note_answer(ride_id, kind, f"refused: {message}")
    print(f"rejected {ride_id}: {message}", flush=True)
    return 400, refusal(kind, ride_id, message)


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
        return 400, refusal(kind, row["ride_id"], "rideId does not match this callback.")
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
    from plan import decide

    fresh = canonical(body) if isinstance(body, dict) else ""
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM callbacks WHERE token = ?", (token,)).fetchone()
        early = callback_gate(row, "intake", body if isinstance(body, dict) else {}, fresh)
        if early:
            conn.rollback()
            return early
        ride = dict(conn.execute("SELECT * FROM rides WHERE id = ?", (row["ride_id"],)).fetchone())
        if ride["status"] == "cancelled":
            if not claim(conn, token, ride["id"], "intake", fresh):
                conn.rollback()
                return 200, {"ok": True}
            conn.commit()
            return 200, {"ok": True}
        if ride["status"] not in {"planning", "asking"}:
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        conn.rollback()
    finally:
        conn.close()
    # Routing writes the route cache. Doing that while this transaction
    # holds the write lock deadlocks the callback, so judge first.
    kind, payload = decide(ride, body)
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM callbacks WHERE token = ?", (token,)).fetchone()
        early = callback_gate(row, "intake", body if isinstance(body, dict) else {}, fresh)
        if early:
            conn.rollback()
            return early
        ride = dict(conn.execute("SELECT * FROM rides WHERE id = ?", (row["ride_id"],)).fetchone())
        if ride["status"] == "cancelled":
            if not claim(conn, token, ride["id"], "intake", fresh):
                conn.rollback()
                return 200, {"ok": True}
            conn.commit()
            return 200, {"ok": True}
        if ride["status"] not in {"planning", "asking"}:
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        if kind == "refuse":
            conn.rollback()
            return refuse_or_direct(ride, payload)
        if kind == "fail":
            if not claim(conn, token, ride["id"], "intake", fresh):
                conn.rollback()
                return saved_answer(token, fresh)
            conn.execute(
                """
                UPDATE rides
                SET error = ?, crew_error = ?, rider_message = ?
                WHERE id = ? AND status IN ('planning', 'asking')
                """,
                (payload, payload, payload, ride["id"]),
            )
            conn.commit()
            note_answer(ride["id"], "intake", f"refused: {payload}")
            return 200, present(get_ride(ride["id"]))
        if not claim(conn, token, ride["id"], "intake", fresh):
            conn.rollback()
            return saved_answer(token, fresh)
        if kind == "ask":
            wrote = conn.execute(
                """
                UPDATE rides
                SET status = 'asking', asked = ?, replies_json = ?, error = NULL, crew_error = NULL, rider_message = NULL
                WHERE id = ? AND status IN ('planning', 'asking')
                """,
                (payload["question"], json.dumps(payload.get("replies") or []), ride["id"]),
            ).rowcount
        else:
            blob = json.dumps({
                "options": payload["options"],
                "recommend": payload["recommend"],
                "reason": payload["reason"],
            })
            wrote = conn.execute(
                """
                UPDATE rides
                SET status = 'choosing', options_json = ?, rider_line = ?, urgent = ?,
                    checked_json = ?, remembered = ?, understood_json = ?,
                    error = NULL, crew_error = NULL, rider_message = NULL
                WHERE id = ? AND status IN ('planning', 'asking')
                """,
                (
                    blob,
                    payload["reason"],
                    1 if payload["urgent"] else 0,
                    json.dumps(payload["checked"]),
                    payload["remembered"],
                    json.dumps(payload["understood"]),
                    ride["id"],
                ),
            ).rowcount
        if wrote != 1:
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        conn.commit()
    finally:
        conn.close()
    note_answer(ride["id"], "intake", "accepted")
    return 200, present(get_ride(ride["id"]))


def apply_note(token, body):
    if not isinstance(body, dict):
        return 400, {"error": "Expected a JSON object"}
    note = body.get("note")
    if not isinstance(note, str) or not note.strip() or len(note) > 80:
        return 400, {"error": "A note can be 80 characters."}
    row = get_callback(token)
    if not row:
        return 403, {"error": "This callback token is unknown."}
    if body.get("rideId") != row["ride_id"]:
        return 400, {"error": "rideId does not match this callback."}
    if not add_note(row["ride_id"], token, note.strip()):
        return 400, {"error": "Eight notes are the limit for this run."}
    return 200, {"ok": True, "notes": present(get_ride(row["ride_id"]))["notes"]}


def _drive_away(token, body):
    """How long the named driver needs. Measured before the write lock, so the table cache can be saved."""
    if not isinstance(body, dict) or body.get("answer") == "hold":
        return None
    name = body.get("driverName")
    if not isinstance(name, str) or not name.strip():
        return None
    with connect() as look:
        row = look.execute("SELECT ride_id FROM callbacks WHERE token = ?", (token,)).fetchone()
        if not row:
            return None
        driver = look.execute("SELECT * FROM drivers WHERE name = ?", (name.strip(),)).fetchone()
        ride = look.execute("SELECT * FROM rides WHERE id = ?", (row["ride_id"],)).fetchone()
    if not driver or not ride:
        return None
    from calls import minutes_away as drive_away

    return drive_away(
        {
            "minutesAway": driver["minutes_away"] or 0,
            "waitLat": driver["wait_lat"],
            "waitLng": driver["wait_lng"],
        },
        dict(ride),
    )


def apply_dispatch(token, body):
    if isinstance(body, dict):
        body = dict(body)
        body.setdefault("driverName", None)
        body.setdefault("pickupInMinutes", None)
        body.setdefault("riderLine", None)
        body.setdefault("driverBrief", None)
    fresh = canonical(body)
    problems = check_fields("dispatchCallback", body)
    away_ready = _drive_away(token, body)
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM callbacks WHERE token = ?", (token,)).fetchone()
        early = callback_gate(row, "dispatch", body, fresh)
        if early:
            conn.rollback()
            return early
        ride = dict(conn.execute("SELECT * FROM rides WHERE id = ?", (row["ride_id"],)).fetchone())
        if ride["status"] == "cancelled":
            if not claim(conn, token, ride["id"], "dispatch", fresh):
                conn.rollback()
                return 200, {"ok": True}
            conn.commit()
            return 200, {"ok": True}
        if ride["status"] not in {"boarded", "dispatching"}:
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        if problems:
            conn.rollback()
            return reject(row["ride_id"], " ".join(problems))
        if body.get("answer") == "hold":
            reason = body.get("reason") if isinstance(body.get("reason"), str) else ""
            if not reason.strip():
                conn.rollback()
                return reject(ride["id"], "reason must be text.")
            free = drivers_available(conn, time.time())
            if free:
                conn.rollback()
                return reject(ride["id"], f"{free[0]} is available. Assign a driver.")
            if not claim(conn, token, ride["id"], "dispatch", fresh):
                conn.rollback()
                return saved_answer(token, fresh)
            held_line = body.get("riderLine") if isinstance(body.get("riderLine"), str) else None
            wrote = conn.execute(
                """
                UPDATE rides
                SET status = 'holding', driver_name = NULL, pickup_at = NULL, dispatch_reason = ?,
                    rider_line = COALESCE(?, rider_line),
                    held_at = ?, error = NULL, crew_error = NULL, rider_message = NULL
                WHERE id = ? AND status IN ('boarded', 'dispatching')
                """,
                (reason.strip(), held_line, time.time(), ride["id"]),
            ).rowcount
            if wrote != 1:
                conn.rollback()
                return 409, {"error": f"This ride is already {ride['status']}."}
            conn.commit()
            note_answer(ride["id"], "dispatch", "accepted")
            return 200, present(get_ride(ride["id"]))
        minutes, problem = minute_problem(body.get("pickupInMinutes"))
        if problem:
            conn.rollback()
            return reject(ride["id"], problem)
        name = body.get("driverName")
        if not isinstance(name, str) or not name.strip():
            conn.rollback()
            return reject(ride["id"], "driverName must be text.")
        name = name.strip()
        driver = conn.execute("SELECT * FROM drivers WHERE name = ?", (name,)).fetchone()
        if not driver:
            conn.rollback()
            return reject(ride["id"], f"{name} is not on the roster. Pick a driver from the roster.")
        now = time.time()
        away = away_ready if away_ready is not None else (driver["minutes_away"] or 0)
        if minutes < away:
            conn.rollback()
            return reject(
                ride["id"],
                f"pickupInMinutes is sooner than {name} can arrive. {name} is {away} minutes away.",
            )
        shift = driver["shift"]
        if shift == "busy" and driver["busy_until"] is not None and driver["busy_until"] <= now:
            shift = "free"
        if shift == "off":
            conn.rollback()
            return reject(ride["id"], f"{name} is off shift. Pick a driver who is free.")
        busy = conn.execute(
            """
            SELECT id FROM rides
            WHERE driver_name = ? AND status IN ('assigned', 'accepted', 'started')
            """,
            (name,),
        ).fetchone()
        if busy or shift != "free":
            conn.rollback()
            return reject(ride["id"], f"{name} is busy. Pick a free driver.")
        if not claim(conn, token, ride["id"], "dispatch", fresh):
            conn.rollback()
            return saved_answer(token, fresh)
        brief = body.get("driverBrief") if isinstance(body.get("driverBrief"), str) else None
        if brief is not None and len(brief) > 300:
            conn.rollback()
            return reject(ride["id"], "driverBrief must be at most 300 characters.")
        rider_line = body.get("riderLine") if isinstance(body.get("riderLine"), str) and body["riderLine"].strip() else None
        wrote = conn.execute(
            """
            UPDATE rides
            SET status = 'assigned', driver_name = ?, pickup_at = ?, dispatch_reason = ?,
                driver_brief = COALESCE(?, driver_brief), rider_line = COALESCE(?, rider_line),
                assigned_at = ?, error = NULL, crew_error = NULL, rider_message = NULL
            WHERE id = ? AND status IN ('boarded', 'dispatching')
            """,
            (name, now + minutes * 60, body["reason"].strip(), brief, rider_line, now, ride["id"]),
        ).rowcount
        if wrote != 1:
            conn.rollback()
            return 409, {"error": f"This ride is already {ride['status']}."}
        conn.commit()
    finally:
        conn.close()
    note_answer(ride["id"], "dispatch", "accepted")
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
    result = set_shift(name, mode, minutes)
    if not result:
        return 404, {"error": "Driver not found"}
    driver, changed = result
    if changed and mode == "free":
        release_held()
    return 200, driver


def release_held():
    ride_id = claim_oldest_held()
    if ride_id:
        spawn(fire_dispatch, ride_id)


def retry_dispatch(ride_id):
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    view = present(ride, crew=True)
    if not view["crewCanRetry"]:
        return 409, {"error": "Dispatch is still within the wait"}
    if not claim_retry(ride_id):
        saved = present(get_ride(ride_id), crew=True)
        saved["canRetry"] = False
        saved["crewCanRetry"] = False
        return 200, saved
    if ride["status"] in {"planning", "booking", "asking"}:
        spawn(fire_intake_for, ride_id)
    else:
        spawn(fire_dispatch, ride_id)
    return 200, present(get_ride(ride_id), crew=True)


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
    return 200, present(get_ride(ride_id), crew=True)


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
        if path == "/api/grok/intake/probe":
            if method == "GET":
                self.send_json(405, {"error": "POST the answer to this callback."})
                return
            self.send_json(403, {"error": "This callback token is unknown."})
            return
        match = CALLBACK_PATH.match(path)
        if not match:
            self.send_json(404, {"error": "Not found"})
            return
        if method != "POST":
            self.send_json(405, {"error": "POST the answer to this callback."})
            return
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        kind, token = match.group(1), match.group(2)
        if kind == "note":
            self.send_json(*apply_note(token, body))
            return
        if kind == "intake":
            self.send_json(*apply_intake(token, body))
            return
        self.send_json(*apply_dispatch(token, body))


def note_probe(status, when=None):
    failures = 0 if status == 405 else tunnel_row()["failures"] + 1
    save_tunnel(failures < 2, status, time.time() if when is None else when, failures)
    return failures


def reset_heal():
    _HEAL["not_before"] = 0.0
    _HEAL["hold"] = False


def consider_heal(replace, now=None):
    """Replace once the probe has failed twice. One at a time, never in practice."""
    if env("PRACTICE") == "1":
        return False
    now = time.time() if now is None else now
    row = tunnel_row()
    if row["failures"] < 2:
        _HEAL["hold"] = False
        return False
    if _HEAL["hold"] or now < _HEAL["not_before"]:
        return False
    if not _HEAL["lock"].acquire(blocking=False):
        return False
    try:
        row = tunnel_row()
        if row["failures"] < 2 or _HEAL["hold"] or now < _HEAL["not_before"] or env("PRACTICE") == "1":
            return False
        try:
            url = replace()
        except Exception as exc:
            _HEAL["not_before"] = now + float(env("TUNNEL_REPLACE_SECONDS") or 30)
            print(f"tunnel replace failed: {exc}", flush=True)
            return False
        _HEAL["hold"] = True
        print(f"tunnel replaced {url}" if url else "tunnel replaced", flush=True)
        return True
    finally:
        _HEAL["lock"].release()


def replace_recorded_tunnel():
    """The real replace step. Skipped when this process pinned the public address."""
    if (os.environ.get("PUBLIC_BASE_URL") or "").strip():
        raise RuntimeError("The public address is pinned.")
    import launch

    url = launch.heal_tunnel()
    note_probe(405)
    return url


def probe_once():
    base = env("PUBLIC_BASE_URL").rstrip("/")
    status = None
    if base:
        url = base + "/api/grok/intake/probe"
        request = urllib.request.Request(url, method="GET", headers={"User-Agent": "the-long-way/1.0"})
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                status = response.status
        except urllib.error.HTTPError as err:
            status = err.code
        except Exception:
            status = None
    note_probe(status)
    return status


def wait_gate():
    port = int(env("CREW_PUBLIC_PORT") or "8644")
    url = f"http://127.0.0.1:{port}/api/grok/intake/probe"
    deadline = time.time() + 3
    while time.time() < deadline:
        try:
            urllib.request.urlopen(urllib.request.Request(url, method="GET"), timeout=0.5)
        except urllib.error.HTTPError as err:
            if err.code == 405:
                return
        except Exception:
            time.sleep(0.02)


def flush_dispatches():
    if tunnel_blocks():
        return
    for ride_id in take_queued():
        spawn(fire_dispatch, ride_id)


def watch_shifts():
    while True:
        time.sleep(float(env("SWEEP_SECONDS") or 15))
        try:
            if expire_busy():
                release_held()
        except Exception as exc:
            print(f"sweep failed: {exc}", flush=True)


def address_pinned():
    return bool((os.environ.get("PUBLIC_BASE_URL") or "").strip())


def watch_tunnel():
    while True:
        time.sleep(float(env("TUNNEL_PROBE_SECONDS") or 15))
        try:
            probe_once()
            if env("PRACTICE") != "1" and not address_pinned():
                consider_heal(replace_recorded_tunnel)
            flush_dispatches()
        except Exception as exc:
            print(f"probe failed: {exc}", flush=True)


def main():
    init()
    port = int(env("CREW_PORT") or "8643")
    public_port = int(env("CREW_PUBLIC_PORT") or "8644")
    server = ThreadingHTTPServer((HOST, port), Crew)
    gate = ThreadingHTTPServer((HOST, public_port), Gate)
    threading.Thread(target=gate.serve_forever, daemon=True).start()
    wait_gate()
    probe_once()
    threading.Thread(target=watch_shifts, daemon=True).start()
    threading.Thread(target=watch_tunnel, daemon=True).start()
    print(f"Crew app at http://{HOST}:{port}", flush=True)
    print(f"Grok callbacks at http://{HOST}:{public_port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
