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
              last_retry_at REAL,
              held_at REAL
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
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS runs (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              ride TEXT NOT NULL,
              kind TEXT NOT NULL,
              run_id TEXT,
              sent_at REAL NOT NULL,
              ack_seconds REAL,
              answered_at REAL,
              answer_seconds REAL,
              outcome TEXT
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS tunnel (
              id INTEGER PRIMARY KEY CHECK (id = 1),
              ok INTEGER NOT NULL,
              status INTEGER,
              checked_at REAL,
              failures INTEGER NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS dispatch_wait (
              ride_id TEXT PRIMARY KEY
            );
            """
        )
        ensure_column(conn, "rides", "crew_error", "TEXT")
        ensure_column(conn, "rides", "rider_message", "TEXT")
        ensure_column(conn, "rides", "last_retry_at", "REAL")
        ensure_column(conn, "rides", "held_at", "REAL")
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


def begin_attempt(ride_id, kind):
    """Stamp a new attempt only from a status it may start from. Clear the previous messages."""
    now = time.time()
    if kind == "intake":
        statement = """
            UPDATE rides
            SET intake_started_at = ?, error = NULL, crew_error = NULL,
                rider_message = NULL, intake_run_id = NULL
            WHERE id = ? AND status = 'booking'
        """
        values = (now, ride_id)
    else:
        statement = """
            UPDATE rides
            SET status = 'dispatching', dispatch_started_at = ?, error = NULL,
                crew_error = NULL, rider_message = NULL, dispatch_run_id = NULL
            WHERE id = ? AND status IN ('boarded', 'dispatching', 'holding')
        """
        values = (now, ride_id)
    with connect() as conn:
        return conn.execute(statement, values).rowcount == 1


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
    """Returns (driver, changed). A Free click on an already free driver does not change."""
    now = time.time()
    until = None
    if shift == "busy":
        until = now + int(busy_for_minutes) * 60
    with connect() as conn:
        row = conn.execute("SELECT shift, busy_until FROM drivers WHERE name = ?", (name,)).fetchone()
        if not row:
            return None
        current = row["shift"]
        current_until = row["busy_until"]
        if current == "busy" and current_until is not None and current_until <= now:
            current = "free"
            current_until = None
        changed = current != shift
        if changed:
            conn.execute(
                "UPDATE drivers SET shift = ?, busy_until = ? WHERE name = ?",
                (shift, until, name),
            )
    driver = next(item for item in list_drivers(now) if item["name"] == name)
    return driver, changed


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


def drivers_available(conn, now):
    active = {
        row["driver_name"]
        for row in conn.execute(
            """
            SELECT driver_name FROM rides
            WHERE status IN ('assigned', 'accepted', 'started') AND driver_name IS NOT NULL
            """
        )
    }
    found = []
    for driver in conn.execute("SELECT * FROM drivers"):
        shift = driver["shift"]
        if shift == "busy" and driver["busy_until"] is not None and driver["busy_until"] <= now:
            shift = "free"
        if shift == "free" and driver["name"] not in active:
            found.append((driver["minutes_away"] or 0, driver["name"]))
    found.sort()
    return [name for _away, name in found]


def claim_oldest_held():
    """One UPDATE moves the oldest holding ride to dispatching, and only if it is still holding."""
    now = time.time()
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        if not drivers_available(conn, now):
            conn.rollback()
            return None
        row = conn.execute(
            "SELECT id FROM rides WHERE status = 'holding' ORDER BY created_at ASC LIMIT 1"
        ).fetchone()
        if not row:
            conn.rollback()
            return None
        wrote = conn.execute(
            "UPDATE rides SET status = 'dispatching' WHERE id = ? AND status = 'holding'",
            (row["id"],),
        ).rowcount
        if wrote != 1:
            conn.rollback()
            return None
        conn.commit()
        return row["id"]
    finally:
        conn.close()


def expire_busy():
    """When a Busy timer runs out, record Free and return True so the caller can release."""
    now = time.time()
    changed = False
    with connect() as conn:
        rows = conn.execute(
            "SELECT name FROM drivers WHERE shift = 'busy' AND busy_until IS NOT NULL AND busy_until <= ?",
            (now,),
        ).fetchall()
        for row in rows:
            wrote = conn.execute(
                """
                UPDATE drivers SET shift = 'free', busy_until = NULL
                WHERE name = ? AND shift = 'busy' AND busy_until <= ?
                """,
                (row["name"], now),
            ).rowcount
            changed = changed or wrote == 1
    return changed


def queue_dispatch(ride_id):
    with connect() as conn:
        conn.execute("INSERT OR IGNORE INTO dispatch_wait (ride_id) VALUES (?)", (ride_id,))


def take_queued():
    conn = connect()
    try:
        conn.execute("BEGIN IMMEDIATE")
        rows = conn.execute("SELECT ride_id FROM dispatch_wait").fetchall()
        conn.execute("DELETE FROM dispatch_wait")
        conn.commit()
        return [row["ride_id"] for row in rows]
    finally:
        conn.close()


def tunnel_row():
    with connect() as conn:
        row = conn.execute("SELECT * FROM tunnel WHERE id = 1").fetchone()
    if not row:
        return {"ok": False, "status": None, "checkedAt": None, "failures": 0}
    return {
        "ok": bool(row["ok"]),
        "status": row["status"],
        "checkedAt": row["checked_at"],
        "failures": row["failures"],
    }


def save_tunnel(ok, status, checked_at, failures):
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO tunnel (id, ok, status, checked_at, failures) VALUES (1, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET ok = excluded.ok, status = excluded.status,
              checked_at = excluded.checked_at, failures = excluded.failures
            """,
            (1 if ok else 0, status, checked_at, failures),
        )


def tunnel_blocks(now=None):
    now = time.time() if now is None else now
    row = tunnel_row()
    checked = row["checkedAt"]
    if checked is None:
        return True
    stale = float(env("TUNNEL_STALE_SECONDS") or 90)
    if now - checked > stale:
        return True
    return row["failures"] >= 2


def tunnel_view(now=None):
    now = time.time() if now is None else now
    row = tunnel_row()
    checked = row["checkedAt"]
    stale = float(env("TUNNEL_STALE_SECONDS") or 90)
    fresh = checked is not None and now - checked <= stale
    return {
        "ok": bool(row["failures"] < 2 and fresh),
        "status": row["status"],
        "checkedAt": checked,
    }


def begin_run(ride_id, kind):
    now = time.time()
    with connect() as conn:
        cur = conn.execute(
            """
            INSERT INTO runs (ride, kind, run_id, sent_at, ack_seconds, answered_at, answer_seconds, outcome)
            VALUES (?, ?, NULL, ?, NULL, NULL, NULL, 'no answer')
            """,
            (ride_id, kind, now),
        )
        return cur.lastrowid


def note_ack(row_id, run_id, ack_seconds, outcome):
    with connect() as conn:
        conn.execute(
            "UPDATE runs SET run_id = ?, ack_seconds = ?, outcome = ? WHERE id = ?",
            (run_id, ack_seconds, outcome, row_id),
        )


def note_answer(ride_id, kind, outcome):
    now = time.time()
    with connect() as conn:
        row = conn.execute(
            """
            SELECT id, sent_at FROM runs
            WHERE ride = ? AND kind = ? AND answered_at IS NULL
            ORDER BY id DESC LIMIT 1
            """,
            (ride_id, kind),
        ).fetchone()
        if not row:
            return
        conn.execute(
            "UPDATE runs SET answered_at = ?, answer_seconds = ?, outcome = ? WHERE id = ?",
            (now, now - row["sent_at"], outcome, row["id"]),
        )


def tonight_summary(now=None):
    now = time.time() if now is None else now
    local = time.localtime(now)
    midnight = time.mktime((local.tm_year, local.tm_mon, local.tm_mday, 0, 0, 0, 0, 0, -1))
    with connect() as conn:
        rides = conn.execute(
            "SELECT created_at, assigned_at FROM rides WHERE created_at >= ?",
            (midnight,),
        ).fetchall()
        runs = conn.execute(
            "SELECT answer_seconds FROM runs WHERE sent_at >= ?",
            (midnight,),
        ).fetchall()
    assigned = [row for row in rides if row["assigned_at"]]
    last = max(assigned, key=lambda row: row["assigned_at"]) if assigned else None
    samples = sorted(row["answer_seconds"] for row in runs if row["answer_seconds"] is not None)
    median = None
    if samples:
        mid = len(samples) // 2
        median = samples[mid] if len(samples) % 2 else (samples[mid - 1] + samples[mid]) / 2
    return {
        "ridesTonight": len(rides),
        "runsTonight": len(runs),
        "medianSecondsToAnswer": median,
        "lastAssignmentSeconds": None if last is None else round(last["assigned_at"] - last["created_at"], 3),
    }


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


def present(ride, now=None, crew=False):
    from office import wait_seconds

    now = time.time() if now is None else now
    status = ride["status"]
    since = {
        "booking": ride["intake_started_at"] or ride["created_at"],
        "boarded": ride["boarded_at"],
        "dispatching": ride["dispatch_started_at"] or ride["boarded_at"],
        "holding": ride.get("held_at") or ride["boarded_at"] or ride["created_at"],
        "assigned": ride["assigned_at"],
        "accepted": ride["accepted_at"],
        "started": ride["started_at"],
        "completed": ride["completed_at"],
    }.get(status, ride["created_at"])
    seconds = max(0, int(now - since)) if since else 0
    limit = wait_seconds()
    waiting = status in {"booking", "dispatching", "holding"} or (
        status == "boarded" and not ride["dispatch_started_at"]
    )
    slow = waiting and seconds >= limit
    late = waiting and seconds >= limit * 2
    if status == "booking":
        run_id = ride["intake_run_id"]
    else:
        run_id = ride["dispatch_run_id"]
    office_down = tunnel_blocks(now)
    rider = ride.get("rider_message")
    if not rider and office_down and waiting:
        rider = "Grok cannot reach us"
    elif not rider and late:
        rider = "Grok has not answered."
    elif not rider and slow:
        rider = "Grok is taking longer than usual."
    elif not rider and ride["error"]:
        rider = ride["error"]
    failed = ride.get("error") == "The call to Grok failed before a run started." and not run_id
    refused = ride.get("rider_message") == "The office is sorting out your ride."
    last = ride.get("last_retry_at")
    cooled = last is not None and (now - last) < limit * 2
    can_retry = status == "booking" and not refused and not cooled and (late or failed)
    crew_retry = False
    if not cooled:
        if refused and status in {"booking", "boarded", "dispatching", "holding"}:
            crew_retry = True
        elif late and status in {"boarded", "dispatching", "holding"}:
            crew_retry = True
        elif failed and status in {"boarded", "dispatching"}:
            crew_retry = True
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
        "canRetry": can_retry,
        "crewCanRetry": crew_retry,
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
        "dispatchReason": None if status == "holding" and not crew else ride["dispatch_reason"],
        "directMinutes": ride["direct_minutes"],
        "scenicMinutes": ride["scenic_minutes"],
        "scenicExtraMinutes": ride["scenic_extra"],
        "directPrice": ride["direct_price"],
        "scenicPrice": ride["scenic_price"],
        "price": ride["price"],
        "intakeRunId": ride["intake_run_id"],
        "dispatchRunId": ride["dispatch_run_id"],
        "error": rider,
        "crewError": ride.get("crew_error"),
        "events": events,
    }
