"""One SQLite ledger for the customer app and the crew app."""

import json
import math
import secrets
import sqlite3
import time
from pathlib import Path

from office import ROOT, env, unsafe_phrase

# Fallback minutes, cars, roads, and shift hours are seed data, not measured drives.
# shift hour is local time on a 24-hour clock.
SEED = (
    ("Maya", "Silence", 4, "Kerrytown", 42.28421, -83.74588, "a dark blue Civic", "the downtown grid and Kerrytown", 22),
    ("Jonah", "A little", 6, "the Michigan Union", 42.27517, -83.74151, "a silver Prius", "State Street and the campus edge", 18),
    ("Priya", "Talk to me", 9, "North Campus", 42.29118, -83.71577, "a white Outback", "Fuller Road and the north campus hills", 21),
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
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS route_cache (
              key TEXT PRIMARY KEY,
              service TEXT NOT NULL,
              body TEXT NOT NULL,
              saved_at REAL NOT NULL
            );
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS notes (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              ride_id TEXT NOT NULL,
              token TEXT NOT NULL,
              note TEXT NOT NULL,
              created_at REAL NOT NULL
            );
            """
        )
        ensure_column(conn, "rides", "crew_error", "TEXT")
        ensure_column(conn, "rides", "rider_message", "TEXT")
        ensure_column(conn, "rides", "last_retry_at", "REAL")
        ensure_column(conn, "rides", "held_at", "REAL")
        ensure_column(conn, "rides", "pickup_lat", "REAL")
        ensure_column(conn, "rides", "pickup_lng", "REAL")
        ensure_column(conn, "rides", "dest_lat", "REAL")
        ensure_column(conn, "rides", "dest_lng", "REAL")
        ensure_column(conn, "rides", "pickup_name", "TEXT")
        ensure_column(conn, "rides", "rider_key", "TEXT")
        ensure_column(conn, "rides", "rider_name", "TEXT")
        ensure_column(conn, "rides", "said_json", "TEXT")
        ensure_column(conn, "rides", "asked", "TEXT")
        ensure_column(conn, "rides", "replies_json", "TEXT")
        ensure_column(conn, "rides", "replied", "TEXT")
        ensure_column(conn, "rides", "options_json", "TEXT")
        ensure_column(conn, "rides", "chosen_name", "TEXT")
        ensure_column(conn, "rides", "checked_json", "TEXT")
        ensure_column(conn, "rides", "remembered", "TEXT")
        ensure_column(conn, "rides", "places_json", "TEXT")
        ensure_column(conn, "rides", "understood_json", "TEXT")
        ensure_column(conn, "rides", "practice", "INTEGER NOT NULL DEFAULT 0")
        ensure_column(conn, "runs", "practice", "INTEGER NOT NULL DEFAULT 0")
        ensure_column(conn, "drivers", "minutes_away", "INTEGER NOT NULL DEFAULT 0")
        ensure_column(conn, "drivers", "wait_name", "TEXT")
        ensure_column(conn, "drivers", "wait_lat", "REAL")
        ensure_column(conn, "drivers", "wait_lng", "REAL")
        ensure_column(conn, "drivers", "car", "TEXT")
        ensure_column(conn, "drivers", "knows", "TEXT")
        ensure_column(conn, "drivers", "shift_end", "INTEGER")
        count = conn.execute("SELECT COUNT(*) AS n FROM drivers").fetchone()["n"]
        if count == 0:
            conn.executemany(
                """
                INSERT INTO drivers (
                  name, talk, shift, busy_until, minutes_away, wait_name, wait_lat, wait_lng, car, knows, shift_end
                ) VALUES (?, ?, 'free', NULL, ?, ?, ?, ?, ?, ?, ?)
                """,
                SEED,
            )
        else:
            for name, _talk, away, wait_name, wait_lat, wait_lng, car, knows, shift_end in SEED:
                conn.execute(
                    """
                    UPDATE drivers
                    SET minutes_away = CASE WHEN minutes_away = 0 THEN ? ELSE minutes_away END,
                        wait_name = COALESCE(wait_name, ?),
                        wait_lat = COALESCE(wait_lat, ?),
                        wait_lng = COALESCE(wait_lng, ?),
                        car = COALESCE(car, ?),
                        knows = COALESCE(knows, ?),
                        shift_end = COALESCE(shift_end, ?)
                    WHERE name = ?
                    """,
                    (away, wait_name, wait_lat, wait_lng, car, knows, shift_end, name),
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
            ) VALUES (?, ?, 'planning', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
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
        conn.execute(
            """
            UPDATE rides
            SET pickup_lat = ?, pickup_lng = ?, dest_lat = ?, dest_lng = ?, pickup_name = ?,
                rider_key = ?, rider_name = ?, said_json = ?, practice = ?
            WHERE id = ?
            """,
            (
                fields.get("pickup_lat"),
                fields.get("pickup_lng"),
                fields.get("dest_lat"),
                fields.get("dest_lng"),
                fields.get("pickup_name"),
                fields.get("rider_key"),
                fields.get("rider_name"),
                fields.get("said_json"),
                1 if env("PRACTICE") == "1" else 0,
                ride_id,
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
            WHERE id = ? AND status IN ('planning', 'asking')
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


def rides_tonight(name, now=None):
    now = time.time() if now is None else now
    local = time.localtime(now)
    midnight = time.mktime((local.tm_year, local.tm_mon, local.tm_mday, 0, 0, 0, 0, 0, -1))
    with connect() as conn:
        row = conn.execute(
            """
            SELECT COUNT(*) AS n FROM rides
            WHERE driver_name = ? AND created_at >= ? AND practice = 0
              AND status IN ('assigned', 'accepted', 'started', 'completed')
            """,
            (name, midnight),
        ).fetchone()
    return row["n"]


def shift_minutes_left(hour, now=None):
    if hour is None:
        return 240
    now = time.time() if now is None else now
    local = time.localtime(now)
    end = time.mktime((local.tm_year, local.tm_mon, local.tm_mday, int(hour), 0, 0, 0, 0, -1))
    if end <= now:
        end += 24 * 3600
    return max(0, int((end - now) / 60))


def past_rides(rider_key, exclude_id):
    if not rider_key:
        return []
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT destination, chosen_name, scenic_minutes, direct_minutes, route_choice, created_at
            FROM rides
            WHERE rider_key = ? AND id != ? AND chosen_name IS NOT NULL
            ORDER BY created_at DESC LIMIT 3
            """,
            (rider_key, exclude_id),
        ).fetchall()
    found = []
    for row in rows:
        minutes = row["scenic_minutes"] if row["route_choice"] == "scenic" else row["direct_minutes"]
        found.append(
            {
                "date": time.strftime("%Y-%m-%d", time.localtime(row["created_at"])),
                "destination": row["destination"],
                "option": row["chosen_name"],
                "minutes": minutes,
            }
        )
    return found


def add_note(ride_id, token, note):
    with connect() as conn:
        count = conn.execute("SELECT COUNT(*) AS n FROM notes WHERE token = ?", (token,)).fetchone()["n"]
        if count >= 8:
            return False
        conn.execute(
            "INSERT INTO notes (ride_id, token, note, created_at) VALUES (?, ?, ?, ?)",
            (ride_id, token, note, time.time()),
        )
    return True


def notes_for(ride_id, kind=None):
    with connect() as conn:
        if kind:
            rows = conn.execute(
                """
                SELECT notes.note FROM notes
                JOIN callbacks ON callbacks.token = notes.token
                WHERE notes.ride_id = ? AND callbacks.kind = ?
                ORDER BY notes.id
                """,
                (ride_id, kind),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT note FROM notes WHERE ride_id = ? ORDER BY id",
                (ride_id,),
            ).fetchall()
    return [row["note"] for row in rows]


def _json_list(raw):
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if isinstance(data, dict):
        return data.get("options") or []
    return data if isinstance(data, list) else []


def _recommend(raw):
    if not raw:
        return None
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if isinstance(data, dict):
        return data.get("recommend")
    return None


def _plan_reason(raw):
    if not raw:
        return ""
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return ""
    if isinstance(data, dict) and isinstance(data.get("reason"), str):
        return data["reason"]
    return ""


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
                "waitingAt": driver.get("wait_name"),
                "waitLat": driver.get("wait_lat"),
                "waitLng": driver.get("wait_lng"),
                "car": driver.get("car") or "",
                "knows": driver.get("knows") or "",
                "shiftEnd": driver.get("shift_end"),
                "ridesTonight": rides_tonight(driver["name"], now),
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
            INSERT INTO runs (ride, kind, run_id, sent_at, ack_seconds, answered_at, answer_seconds, outcome, practice)
            VALUES (?, ?, NULL, ?, NULL, NULL, NULL, 'no answer', ?)
            """,
            (ride_id, kind, now, 1 if env("PRACTICE") == "1" else 0),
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
            "SELECT created_at, assigned_at FROM rides WHERE created_at >= ? AND practice = 0",
            (midnight,),
        ).fetchall()
        runs = conn.execute(
            "SELECT answer_seconds FROM runs WHERE sent_at >= ? AND practice = 0",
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
    from office import wait_limits

    now = time.time() if now is None else now
    status = ride["status"]
    since = {
        "planning": ride["intake_started_at"] or ride["created_at"],
        "asking": ride["intake_started_at"] or ride["created_at"],
        "choosing": ride["intake_started_at"] or ride["created_at"],
        "booking": ride["intake_started_at"] or ride["created_at"],
        "boarded": ride["boarded_at"],
        "dispatching": ride["dispatch_started_at"] or ride["boarded_at"],
        "holding": ride.get("held_at") or ride["boarded_at"] or ride["created_at"],
        "assigned": ride["assigned_at"],
        "accepted": ride["accepted_at"],
        "started": ride["started_at"],
        "completed": ride["completed_at"],
        "cancelled": ride["created_at"],
    }.get(status, ride["created_at"])
    seconds = max(0, int(now - since)) if since else 0
    slow_at, late_at = wait_limits(status)
    waiting = status in {"planning", "asking", "booking", "dispatching", "holding"} or (
        status == "boarded" and not ride["dispatch_started_at"]
    )
    slow = waiting and seconds >= slow_at
    late = waiting and seconds >= late_at
    if status in {"planning", "asking", "booking"}:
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
    cooled = last is not None and (now - last) < late_at
    can_retry = status in {"planning", "booking"} and not cooled and (late or failed or refused)
    crew_retry = False
    if not cooled:
        if refused and status in {"planning", "asking", "booking", "boarded", "dispatching", "holding"}:
            crew_retry = True
        elif late and status in {"boarded", "dispatching", "holding"}:
            crew_retry = True
        elif failed and status in {"boarded", "dispatching"}:
            crew_retry = True
    step = {
        "planning": "Planning",
        "asking": "A question",
        "choosing": "Choosing",
        "booking": "Planning",
        "boarded": "On the board",
        "dispatching": "Dispatch",
        "holding": "Waiting for a driver",
        "assigned": "Assigned",
        "accepted": "Accepted",
        "started": "Started",
        "completed": "Completed",
        "cancelled": "Cancelled",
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
        "riderKey": ride.get("rider_key") or "",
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
        "options": _json_list(ride.get("options_json")),
        "recommend": _recommend(ride.get("options_json")),
        "reason": _plan_reason(ride.get("options_json")),
        "notes": notes_for(
            ride["id"],
            "intake" if status in {"planning", "asking", "choosing"} else "dispatch",
        ) if ride.get("id") else [],
        "chosen": ride.get("chosen_name"),
        "question": ride.get("asked"),
        "replies": _json_list(ride.get("replies_json")),
        "replied": ride.get("replied"),
        "checked": _json_list(ride.get("checked_json")),
        "remembered": ride.get("remembered") or "",
        "pickupName": ride.get("pickup_name"),
        "practice": bool(ride.get("practice")),
    }
