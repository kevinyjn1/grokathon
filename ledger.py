"""One SQLite ledger for the customer app and the crew app."""

import math
import secrets
import sqlite3
import time
from pathlib import Path

from office import ROOT, env, unsafe_phrase

# minutes_away values are placeholders, not measured drive times.
SEED = (
    ("Maya", "Silence", 4),
    ("Jonah", "A little", 6),
    ("Priya", "Talk to me", 9),
)

ACTIVE = ("assigned", "accepted", "started")


def ledger_path():
    raw = env("LEDGER_PATH")
    return Path(raw) if raw else ROOT / "data" / "ledger.sqlite"


def connect():
    path = ledger_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path, timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=5000")
    for _ in range(5):
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            break
        except sqlite3.OperationalError:
            time.sleep(0.05)
    else:
        conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init():
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS rides (
              id TEXT PRIMARY KEY,
              created_at REAL NOT NULL,
              status TEXT NOT NULL,
              mood TEXT NOT NULL,
              destination_id TEXT NOT NULL,
              destination TEXT NOT NULL,
              talk TEXT NOT NULL,
              note TEXT NOT NULL,
              spare_minutes INTEGER NOT NULL,
              route_choice TEXT,
              urgent INTEGER NOT NULL DEFAULT 0,
              unsafe_phrase INTEGER NOT NULL DEFAULT 0,
              driver_brief TEXT,
              rider_line TEXT,
              driver_name TEXT,
              pickup_at REAL,
              dispatch_reason TEXT,
              direct_minutes INTEGER NOT NULL,
              scenic_minutes INTEGER NOT NULL,
              scenic_extra INTEGER NOT NULL,
              direct_price INTEGER NOT NULL,
              scenic_price INTEGER NOT NULL,
              price INTEGER,
              intake_run_id TEXT,
              dispatch_run_id TEXT,
              intake_started_at REAL,
              boarded_at REAL,
              dispatch_started_at REAL,
              assigned_at REAL,
              accepted_at REAL,
              started_at REAL,
              completed_at REAL,
              error TEXT,
              crew_error TEXT,
              rider_message TEXT,
              last_retry_at REAL
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS drivers (
              name TEXT PRIMARY KEY,
              talk TEXT NOT NULL,
              shift TEXT NOT NULL,
              busy_until REAL,
              minutes_away INTEGER NOT NULL DEFAULT 0
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS callbacks (
              token TEXT PRIMARY KEY,
              ride_id TEXT NOT NULL,
              kind TEXT NOT NULL,
              state TEXT NOT NULL,
              accepted_json TEXT,
              created_at REAL NOT NULL
            );
            """
        )
        ensure_column(conn, "rides", "crew_error", "TEXT")
        ensure_column(conn, "rides", "rider_message", "TEXT")
        ensure_column(conn, "rides", "last_retry_at", "REAL")
        ensure_column(conn, "drivers", "minutes_away", "INTEGER NOT NULL DEFAULT 0")
        count = conn.execute("SELECT COUNT(*) AS n FROM drivers").fetchone()["n"]
        if count == 0:
            conn.executemany(
                "INSERT INTO drivers (name, talk, shift, busy_until, minutes_away) VALUES (?, ?, 'free', NULL, ?)",
                SEED,
            )
        else:
            for name, _talk, away in SEED:
                conn.execute(
                    "UPDATE drivers SET minutes_away = ? WHERE name = ? AND minutes_away = 0",
                    (away, name),
                )
        conn.commit()
    finally:
        conn.close()


def ensure_column(conn, table, column, declaration):
    have = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
    if column not in have:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {declaration}")


def row_ride(row):
    return dict(row) if row else None


def create_ride(fields):
    ride_id = "ride_" + secrets.token_hex(4)
    now = time.time()
    phrase = fields["unsafe"] if "unsafe" in fields else unsafe_phrase(fields["mood"], fields["talk"], fields["note"])
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO rides (
              id, created_at, status, mood, destination_id, destination, talk, note,
              spare_minutes, urgent, unsafe_phrase, direct_minutes, scenic_minutes,
              scenic_extra, direct_price, scenic_price
            ) VALUES (?, ?, 'booking', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
            """,
            (
                ride_id,
                now,
                fields["mood"],
                fields["destination_id"],
                fields["destination"],
                fields["talk"],
                fields["note"],
                fields["spare_minutes"],
                1 if phrase else 0,
                fields["direct_minutes"],
                fields["scenic_minutes"],
                fields["scenic_extra"],
                fields["direct_price"],
                fields["scenic_price"],
            ),
        )
    return get_ride(ride_id)


def get_ride(ride_id):
    with connect() as conn:
        row = conn.execute("SELECT * FROM rides WHERE id = ?", (ride_id,)).fetchone()
    return row_ride(row)


def list_rides():
    with connect() as conn:
        rows = conn.execute("SELECT * FROM rides ORDER BY created_at DESC").fetchall()
    return [row_ride(row) for row in rows]


def update_ride(ride_id, **fields):
    if not fields:
        return get_ride(ride_id)
    keys = list(fields)
    sets = ", ".join(f"{key} = ?" for key in keys)
    with connect() as conn:
        conn.execute(
            f"UPDATE rides SET {sets} WHERE id = ?",
            [fields[key] for key in keys] + [ride_id],
        )
    return get_ride(ride_id)


def issue_token(ride_id, kind):
    token = secrets.token_urlsafe(18)
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO callbacks (token, ride_id, kind, state, accepted_json, created_at)
            VALUES (?, ?, ?, 'open', NULL, ?)
            """,
            (token, ride_id, kind, time.time()),
        )
    return token


def get_callback(token):
    with connect() as conn:
        row = conn.execute("SELECT * FROM callbacks WHERE token = ?", (token,)).fetchone()
    return dict(row) if row else None


def mark_callback(token, accepted_json):
    with connect() as conn:
        conn.execute(
            "UPDATE callbacks SET state = 'used', accepted_json = ? WHERE token = ?",
            (accepted_json, token),
        )


def list_drivers(now=None):
    now = time.time() if now is None else now
    with connect() as conn:
        drivers = [dict(row) for row in conn.execute("SELECT * FROM drivers ORDER BY name")]
        active = {
            row["driver_name"]
            for row in conn.execute(
                f"SELECT driver_name FROM rides WHERE status IN ({','.join('?' * len(ACTIVE))}) AND driver_name IS NOT NULL",
                ACTIVE,
            )
        }
    views = []
    for driver in drivers:
        shift = driver["shift"]
        until = driver["busy_until"]
        if shift == "busy" and until is not None and until <= now:
            shift = "free"
            until = None
        working = driver["name"] in active
        available = shift == "free" and not working
        views.append(
            {
                "name": driver["name"],
                "talk": driver["talk"],
                "shift": shift,
                "busyUntil": clock(until) if until else None,
                "busyUntilAt": until,
                "activeJob": working,
                "available": available,
                "minutesAway": driver["minutes_away"],
            }
        )
    return views


def set_shift(name, shift, busy_for_minutes=None):
    now = time.time()
    until = None
    if shift == "busy":
        until = now + int(busy_for_minutes) * 60
    with connect() as conn:
        found = conn.execute("SELECT name FROM drivers WHERE name = ?", (name,)).fetchone()
        if not found:
            return None
        conn.execute(
            "UPDATE drivers SET shift = ?, busy_until = ? WHERE name = ?",
            (shift, until, name),
        )
    return next(item for item in list_drivers(now) if item["name"] == name)


def claim_retry(ride_id):
    """One retry per wait. The loser leaves the ride untouched."""
    from office import wait_seconds

    now = time.time()
    limit = wait_seconds()
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT last_retry_at FROM rides WHERE id = ?", (ride_id,)).fetchone()
        if not row:
            conn.rollback()
            return False
        last = row["last_retry_at"]
        if last is not None and now - last < limit:
            conn.rollback()
            return False
        wrote = conn.execute(
            """
            UPDATE rides SET last_retry_at = ?
            WHERE id = ? AND (last_retry_at IS NULL OR last_retry_at <= ?)
            """,
            (now, ride_id, now - limit),
        ).rowcount
        conn.commit()
        return wrote == 1
    finally:
        conn.close()


def oldest_held():
    with connect() as conn:
        row = conn.execute(
            "SELECT id FROM rides WHERE status = 'holding' ORDER BY created_at ASC LIMIT 1"
        ).fetchone()
    return row["id"] if row else None


def clock(stamp):
    if stamp is None:
        return None
    try:
        stamp = float(stamp)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(stamp):
        return None
    try:
        return time.strftime("%-I:%M %p", time.localtime(stamp)).lstrip()
    except (OverflowError, OSError, ValueError):
        return None


def present(ride, now=None):
    from office import wait_seconds

    now = time.time() if now is None else now
    status = ride["status"]
    since = {
        "booking": ride["intake_started_at"] or ride["created_at"],
        "boarded": ride["boarded_at"],
        "dispatching": ride["dispatch_started_at"] or ride["boarded_at"],
        "holding": ride["boarded_at"] or ride["created_at"],
        "assigned": ride["assigned_at"],
        "accepted": ride["accepted_at"],
        "started": ride["started_at"],
        "completed": ride["completed_at"],
    }.get(status, ride["created_at"])
    seconds = max(0, int(now - since)) if since else 0
    limit = wait_seconds()
    waiting = status in {"booking", "dispatching"} or (status == "boarded" and not ride["dispatch_started_at"])
    slow = waiting and seconds >= limit
    late = waiting and seconds >= limit * 2
    if status == "booking":
        run_id = ride["intake_run_id"]
    else:
        run_id = ride["dispatch_run_id"]
    false_start = ride["error"] == "The call to Grok failed before a run started." and bool(run_id)
    rider = ride.get("rider_message")
    if false_start:
        rider = None
    if not rider and late:
        rider = "Grok has not answered."
    elif not rider and slow:
        rider = "Grok is taking longer than usual."
    elif not rider and ride["error"] and not false_start:
        rider = ride["error"]
    failed = bool(ride.get("crew_error") or ride["error"]) and not run_id and status in {"booking", "boarded", "dispatching"}
    step = {
        "booking": "Intake",
        "boarded": "On the board",
        "dispatching": "Dispatch",
        "holding": "Waiting for a driver",
        "assigned": "Assigned",
        "accepted": "Accepted",
        "started": "Started",
        "completed": "Completed",
    }.get(status, status)
    events = []
    marks = (
        ("Request received", ride["created_at"], None),
        ("Intake run started", ride["intake_started_at"], ride["intake_run_id"]),
        ("Job on the board", ride["boarded_at"], ride["route_choice"]),
        ("Dispatch run started", ride["dispatch_started_at"], ride["dispatch_run_id"]),
        ("Driver and pickup", ride["assigned_at"], ride["driver_name"]),
        ("Accepted", ride["accepted_at"], None),
        ("Started", ride["started_at"], None),
        ("Completed", ride["completed_at"], None),
    )
    for name, stamp, detail in marks:
        if stamp is None:
            continue
        events.append(
            {
                "name": name,
                "time": clock(stamp),
                "seconds": max(0, int(stamp - ride["created_at"])),
                "detail": detail,
            }
        )
    return {
        "id": ride["id"],
        "status": status,
        "step": step,
        "seconds": seconds,
        "timedOut": late,
        "canRetry": late or failed,
        "mood": ride["mood"],
        "destinationId": ride["destination_id"],
        "destination": ride["destination"],
        "talk": ride["talk"],
        "note": ride["note"],
        "spareMinutes": ride["spare_minutes"],
        "routeChoice": ride["route_choice"],
        "urgent": bool(ride["urgent"]),
        "unsafePhrase": bool(ride["unsafe_phrase"]),
        "driverBrief": ride["driver_brief"],
        "riderLine": ride["rider_line"],
        "driverName": ride["driver_name"],
        "pickupTime": clock(ride["pickup_at"]),
        "dispatchReason": ride["dispatch_reason"],
        "directMinutes": ride["direct_minutes"],
        "scenicMinutes": ride["scenic_minutes"],
        "scenicExtraMinutes": ride["scenic_extra"],
        "directPrice": ride["direct_price"],
        "scenicPrice": ride["scenic_price"],
        "price": ride["price"],
        "intakeRunId": ride["intake_run_id"],
        "dispatchRunId": ride["dispatch_run_id"],
        "error": rider,
        "crewError": None if false_start else ride.get("crew_error"),
        "events": events,
    }
