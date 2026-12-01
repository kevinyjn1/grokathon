#!/usr/bin/env python3
"""Offline checks. A pretend Grok, a temporary ledger, and free ports.

Runs while the real desk is up. Does not read or write data/ledger.sqlite.
"""

import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ledger import init as init_ledger  # noqa: E402
from office import BANNED, check_fields  # noqa: E402
from pricing import fare  # noqa: E402

SEEN = []
RESULTS = []
LOCK = threading.Lock()
BANNED_HIT = []


def free_port():
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    return port


def banned(value):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in BANNED:
                BANNED_HIT.append(key)
            banned(item)
    elif isinstance(value, list):
        for item in value:
            banned(item)


class Stub(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length) or b"{}")
        banned(body)
        with LOCK:
            SEEN.append((self.path, body))
        raw = b'{"success":true,"runUuid":"test-run"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)
        if self.path == "/intake":
            threading.Thread(target=reply_intake, args=(body,), daemon=True).start()
        elif self.path == "/dispatch":
            threading.Thread(target=reply_dispatch, args=(body,), daemon=True).start()

    def log_message(self, fmt, *args):
        return


def require_shape(kind, body):
    problems = check_fields(kind, body)
    if problems:
        raise AssertionError((kind, problems))


def post(url, payload):
    data = json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            return response.status, json.loads(response.read())
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read())


def reply_intake(body):
    note = body.get("note") or ""
    if note in {"SILENT", "MANUAL"}:
        return
    if note == "RETRY":
        with LOCK:
            earlier = sum(1 for path, item in SEEN if path == "/intake" and item.get("rideId") == body["rideId"])
        if earlier < 2:
            return
    choice = "scenic"
    urgent = False
    phrase = "i don't feel safe" in note.lower()
    if note.startswith("FORCE_SCENIC"):
        scenic = answer(body, "scenic", False)
        require_shape("intakeCallback", scenic)
        status, _ = post(body["callbackUrl"], scenic)
        with LOCK:
            RESULTS.append(("force", status))
        if status == 400:
            direct = answer(body, "direct", True)
            require_shape("intakeCallback", direct)
            post(body["callbackUrl"], direct)
        return
    if phrase or body["spareMinutes"] < body["scenicExtraMinutes"]:
        choice = "direct"
        urgent = phrase
    payload = answer(body, choice, urgent)
    require_shape("intakeCallback", payload)
    post(body["callbackUrl"], payload)


def answer(body, choice, urgent):
    return {
        "rideId": body["rideId"],
        "routeChoice": choice,
        "driverBrief": "Two sentences for the driver. The rider wants this pace.",
        "riderLine": "This drive matches the time you have.",
        "urgent": urgent,
    }


def reply_dispatch(body):
    note = body.get("note") or ""
    if note in {"SILENT", "MANUAL"}:
        return
    free = [item for item in body.get("roster") or [] if item.get("available")]
    if note == "BAD_DRIVER":
        payload = dispatch_answer(body, "Nobody", 12, "Closest talk style among the free drivers.")
    elif note == "PAST":
        payload = dispatch_answer(body, "Maya", -5, "Closest talk style among the free drivers.")
    elif not free:
        payload = {
            "rideId": body["rideId"],
            "answer": "hold",
            "driverName": None,
            "pickupInMinutes": None,
            "reason": "Nobody is free.",
        }
    else:
        name = pick_driver(body)
        away = next(item["minutesAway"] for item in body["roster"] if item["name"] == name)
        payload = dispatch_answer(body, name, away, "Closest talk style among the free drivers.")
    require_shape("dispatchCallback", payload)
    status, _ = post(body["callbackUrl"], payload)
    with LOCK:
        RESULTS.append((note or "auto", status))


def dispatch_answer(body, name, minutes, reason):
    return {
        "rideId": body["rideId"],
        "answer": "assign",
        "driverName": name,
        "pickupInMinutes": minutes,
        "reason": reason,
    }


def pick_driver(body):
    wanted = {"Silence": "Maya", "A little": "Jonah", "Talk to me": "Priya"}.get(body.get("talk"))
    free = [item["name"] for item in body["roster"] if item["available"]]
    if wanted in free:
        return wanted
    return free[0]


def call(method, url, body=None, host=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    if host:
        req.add_header("Host", host)
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            return response.status, read_body(response.read())
    except urllib.error.HTTPError as err:
        return err.code, read_body(err.read())


def read_body(raw):
    if not raw:
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {}


def wait_up(url, seconds=4):
    deadline = time.time() + seconds
    while time.time() < deadline:
        try:
            call("GET", url)
            return
        except (urllib.error.URLError, ConnectionError):
            time.sleep(0.05)
    raise AssertionError(f"not up: {url}")


def wait_for(url, pred, seconds=6):
    deadline = time.time() + seconds
    last = None
    while time.time() < deadline:
        try:
            status, last = call("GET", url)
        except (urllib.error.URLError, ConnectionError) as err:
            last = str(getattr(err, "reason", err))
            time.sleep(0.1)
            continue
        if status == 200 and pred(last):
            return last
        time.sleep(0.1)
    raise AssertionError(f"timed out waiting for {url}: {last}")


def book(customer, **fields):
    payload = {
        "mood": "Calm",
        "destinationId": "union",
        "talk": "Silence",
        "note": "",
        "spareMinutes": 20,
    }
    payload.update(fields)
    status, ride = call("POST", f"{customer}/api/rides", payload)
    if status != 201:
        raise AssertionError(f"book {status} {ride}")
    return ride["id"]


def finish(crew, ride_id):
    for action in ("accept", "start", "complete"):
        status, body = call("PATCH", f"{crew}/api/jobs/{ride_id}", {"action": action})
        if status != 200:
            raise AssertionError(f"{action} {status} {body}")


def routine_gaps():
    from office import CONTRACT, missing_words

    intake = (ROOT / "bot" / "intake.txt").read_text()
    dispatch = (ROOT / "bot" / "dispatch.txt").read_text()
    gaps = [f"intake.txt:{name}" for name in missing_words(intake, list(CONTRACT["intakeWebhook"]) + list(CONTRACT["intakeCallback"]))]
    for kind in ("dispatchWebhook", "rosterItem", "dispatchCallback"):
        gaps += [f"dispatch.txt:{name}" for name in missing_words(dispatch, list(CONTRACT[kind]))]
    return gaps


def main():
    gaps = routine_gaps()
    if gaps:
        raise SystemExit(f"contract names missing from bot text: {gaps}")

    stub_port, customer_port, crew_port, public_port = free_port(), free_port(), free_port(), free_port()
    ledger = tempfile.NamedTemporaryFile(prefix="longway-", suffix=".sqlite", delete=False)
    ledger.close()
    os.environ["LEDGER_PATH"] = ledger.name
    init_ledger()
    stub = ThreadingHTTPServer(("127.0.0.1", stub_port), Stub)
    threading.Thread(target=stub.serve_forever, daemon=True).start()
    env = os.environ.copy()
    env.update(
        {
            "LEDGER_PATH": ledger.name,
            "CUSTOMER_PORT": str(customer_port),
            "CREW_PORT": str(crew_port),
            "PUBLIC_BASE_URL": f"http://127.0.0.1:{crew_port}",
            "CREW_PUBLIC_PORT": str(public_port),
            "GROK_INTAKE_WEBHOOK_URL": f"http://127.0.0.1:{stub_port}/intake",
            "GROK_INTAKE_BEARER": "test-bearer",
            "GROK_DISPATCH_WEBHOOK_URL": f"http://127.0.0.1:{stub_port}/dispatch",
            "GROK_DISPATCH_BEARER": "test-bearer",
            "WAIT_LIMIT_SECONDS": "1",
        }
    )
    logs = ROOT / "logs"
    logs.mkdir(exist_ok=True)
    customer_log = open(logs / "check-customer.log", "w")
    crew_log = open(logs / "check-crew.log", "w")
    children = [
        subprocess.Popen([sys.executable, "-u", "customer.py"], cwd=ROOT, env=env, stdout=customer_log, stderr=subprocess.STDOUT),
        subprocess.Popen([sys.executable, "-u", "crew.py"], cwd=ROOT, env=env, stdout=crew_log, stderr=subprocess.STDOUT),
    ]
    customer = f"http://127.0.0.1:{customer_port}"
    crew = f"http://127.0.0.1:{crew_port}"
    try:
        wait_for(f"{customer}/api/health", lambda body: body.get("role") == "customer")
        wait_for(f"{crew}/api/health", lambda body: body.get("role") == "crew")
        global GATE
        GATE = public_port
        wait_up(f"http://127.0.0.1:{public_port}/api/grok/intake/probe")
        run_cases(customer, crew, public_port)
        if BANNED_HIT:
            raise SystemExit(f"coordinates sent to Grok: {BANNED_HIT}")
        print("check passed")
    except Exception:
        customer_log.flush()
        crew_log.flush()
        print("--- customer log ---")
        print((logs / "check-customer.log").read_text()[-2000:])
        print("--- crew log ---")
        print((logs / "check-crew.log").read_text()[-2000:])
        raise
    finally:
        for child in children:
            child.terminate()
        stub.shutdown()
        customer_log.close()
        crew_log.close()
        os.unlink(ledger.name)


FAILURES = []
GATE = None


def run_cases(customer, crew, public_port):
    long_way(customer, crew)
    direct(customer, crew)
    unsafe(customer, crew)
    wrong_token(customer, crew)
    reused_token(customer, crew)
    unknown_driver(customer, crew)
    past_pickup(customer, crew)
    scenic_when_unsafe(customer, crew)
    never_answers(customer, crew)
    retry(customer, crew)
    public_host(crew)
    quote(customer)
    for name, fn in (
        ("unsafe spellings", unsafe_spellings),
        ("pickup bounds", pickup_bounds),
        ("one token", one_token),
        ("one driver", one_driver),
        ("one step", one_step),
        ("public gate", lambda customer, crew: public_gate(crew, public_port)),
        ("token masked", token_masked),
        ("allowed files", allowed_files),
        ("hold", hold_for_driver),
        ("minutes away", minutes_away),
        ("one retry", one_retry),
        ("wait marks", wait_marks),
        ("rider sentence", rider_sentence),
        ("fresh ledger", fresh_ledger),
        ("whole call", whole_call),
        ("launcher stops", launcher_stops),
        ("contract", contract_shapes),
        ("desk fields", desk_fields),
    ):
        try:
            fn(customer, crew)
        except Exception as exc:
            FAILURES.append(name)
            print(f"FAIL {name}: {exc}")
    if FAILURES:
        raise SystemExit("failed: " + ", ".join(FAILURES))


def await_webhook(path, pred, seconds=4):
    deadline = time.time() + seconds
    while time.time() < deadline:
        with LOCK:
            for item_path, body in SEEN:
                if item_path == path and pred(body):
                    return body
        time.sleep(0.05)
    raise AssertionError(f"no {path} webhook")


def burst(calls):
    barrier = threading.Barrier(len(calls))
    results = [None] * len(calls)

    def one(index, fn):
        barrier.wait()
        results[index] = fn()

    threads = [threading.Thread(target=one, args=(i, fn)) for i, fn in enumerate(calls)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return results


def unsafe_spellings(customer, crew):
    samples = [
        ("note", "I  don't feel safe"),
        ("note", "I\u00a0don't feel safe"),
        ("note", "I don't\nfeel safe"),
        ("note", "I do not feel safe"),
        ("note", "I don\u2018t feel safe"),
        ("note", "I don\u02bct feel safe"),
        ("note", "I don`t feel safe"),
        ("note", "I don\u00b4t feel safe"),
        ("note", ("x" * 490) + "I don't feel safe"),
        ("mood", ("m" * 70) + " I don't feel safe"),
    ]
    for kind, text in samples:
        fields = {"note": "MANUAL", "spareMinutes": 30}
        if kind == "note":
            fields["note"] = "MANUAL " + text
        else:
            fields["mood"] = text
        ride_id = book(customer, **fields)
        body = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
        status, reply = post(body["callbackUrl"], answer(body, "scenic", False))
        assert status == 400, (kind, status, reply)
        ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
        assert ride["unsafePhrase"] is True, ride["unsafePhrase"]
        assert ride["routeChoice"] is None, ride["routeChoice"]
    print("pass unsafe spellings")


def pickup_bounds(customer, crew):
    from ledger import clock

    assert clock(1e308) is None
    assert clock(float("nan")) is None
    for minutes in (1e308, 1000000, float("nan"), 1.5, 241, -1):
        ride_id, target = dispatch_callback(customer)
        status, reply = post(
            target,
            {
                "rideId": ride_id,
                "answer": "assign",
                "driverName": "Maya",
                "pickupInMinutes": minutes,
                "reason": "Out of range.",
            },
        )
        assert status == 400, (minutes, status, reply)
        listed, _ = call("GET", f"{crew}/api/jobs")
        assert listed == 200, (minutes, listed)
    print("pass pickup bounds")


def dispatch_callback(customer):
    ride_id = book(customer, note="MANUAL", spareMinutes=20)
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    status, reply = post(intake["callbackUrl"], answer(intake, "direct", False))
    assert status == 200, (status, reply)
    body = await_webhook("/dispatch", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    return ride_id, body["callbackUrl"]


def one_token(customer, crew):
    ride_id = book(customer, note="MANUAL", spareMinutes=20)
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    payload = answer(intake, "scenic", False)
    burst([lambda: post(intake["callbackUrl"], payload) for _ in range(3)])
    deadline = time.time() + 2
    count = 0
    while time.time() < deadline:
        with LOCK:
            count = sum(1 for path, item in SEEN if path == "/dispatch" and item.get("rideId") == ride_id)
        if count:
            time.sleep(0.3)
            break
        time.sleep(0.05)
    with LOCK:
        count = sum(1 for path, item in SEEN if path == "/dispatch" and item.get("rideId") == ride_id)
    assert count == 1, count
    print("pass one token")


def one_driver(customer, crew):
    doubles = 0
    for _ in range(6):
        pair = []
        for _ride in range(2):
            ride_id, target = dispatch_callback(customer)
            pair.append((ride_id, target))
        results = burst(
            [
                lambda ride_id=ride_id, target=target: post(
                    target,
                    {
                        "rideId": ride_id,
                        "answer": "assign",
                        "driverName": "Priya",
                        "pickupInMinutes": 12,
                        "reason": "Same moment.",
                    },
                )
                for ride_id, target in pair
            ]
        )
        names = []
        for ride_id, _target in pair:
            ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
            if ride["driverName"] == "Priya":
                names.append(ride_id)
            finish_if_assigned(crew, ride)
        wins = sum(1 for status, _body in results if status == 200)
        if wins != 1 or len(names) != 1:
            doubles += 1
        for ride_id, _target in pair:
            ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
            if ride["status"] in {"assigned", "accepted", "started"}:
                finish(crew, ride_id)
    assert doubles == 0, doubles
    print("pass one driver")


def finish_if_assigned(crew, ride):
    order = {"assigned": ("accept", "start", "complete"), "accepted": ("start", "complete"), "started": ("complete",)}
    for action in order.get(ride["status"], ()):
        call("PATCH", f"{crew}/api/jobs/{ride['id']}", {"action": action})


def one_step(customer, crew):
    ride_id = book(customer, spareMinutes=20, talk="Silence")
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "assigned")
    for action, nxt in (("accept", "accepted"), ("start", "started"), ("complete", "completed")):
        first, first_body = call("PATCH", f"{crew}/api/jobs/{ride_id}", {"action": action})
        second, second_body = call("PATCH", f"{crew}/api/jobs/{ride_id}", {"action": action})
        assert first == 200 and first_body["status"] == nxt, (action, first, first_body)
        assert second == 200 and second_body["status"] == nxt, (action, second, second_body)
    print("pass one step")


def public_gate(crew, public_port):
    public = f"http://127.0.0.1:{public_port}"
    status, body = call("GET", f"{public}/api/jobs")
    assert status == 404, (status, body)
    status, body = call("POST", f"{public}/api/drivers/Maya", {"shift": "off"})
    assert status == 404, (status, body)
    status, _ = call("GET", f"{public}/")
    assert status == 404, status
    status, _ = call("GET", f"{public}/api/health")
    assert status == 404, status
    status, body = call("POST", f"{public}/api/grok/intake/nope", {"rideId": "x"})
    assert status == 403, (status, body)
    status, body = call("GET", f"{crew}/api/jobs", host="grok.test.")
    assert status == 200, (status, body)
    print("pass public gate")


def token_masked(customer, crew):
    text = (ROOT / "logs" / "check-crew.log").read_text(errors="replace")
    leaked = []
    with LOCK:
        urls = [body.get("callbackUrl") or "" for _path, body in SEEN]
    for url in urls:
        token = url.rstrip("/").rsplit("/", 1)[-1]
        if len(token) > 8 and token in text:
            leaked.append(token)
    assert not leaked, len(leaked)
    print("pass token masked")


def allowed_files(customer, crew):
    for base in (customer, crew):
        status, _ = call("GET", f"{base}/LOGS/check-crew.log")
        assert status == 404, (base, status)
    status, _ = call("GET", f"{customer}/index.html")
    assert status == 200, status
    status, _ = call("GET", f"{crew}/crew.html")
    assert status == 200, status
    print("pass allowed files")


def hold_for_driver(customer, crew):
    taken = []
    for talk in ("Silence", "A little", "Talk to me"):
        ride_id = book(customer, talk=talk, spareMinutes=20)
        wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "assigned")
        taken.append(ride_id)
    ride_id, target = dispatch_callback(customer)
    status, reply = post(
        target,
        {
            "rideId": ride_id,
            "answer": "hold",
            "driverName": None,
            "pickupInMinutes": None,
            "reason": "Nobody is free.",
        },
    )
    assert status == 200, (status, reply)
    ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
    assert ride["step"] == "Waiting for a driver", ride["step"]
    assert ride["driverName"] is None
    finish(crew, taken[0])
    again = await_webhook("/dispatch", lambda item, ride_id=ride_id: item.get("rideId") == ride_id and item.get("callbackUrl") != target)
    maya = next(driver for driver in again["roster"] if driver["name"] == "Maya")
    status, reply = post(
        again["callbackUrl"],
        {
            "rideId": ride_id,
            "answer": "assign",
            "driverName": "Maya",
            "pickupInMinutes": maya["minutesAway"],
            "reason": "Maya just finished.",
        },
    )
    assert status == 200, (status, reply)
    ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
    assert ride["driverName"] == "Maya", ride["driverName"]
    finish(crew, ride_id)
    for other in taken[1:]:
        finish(crew, other)
    print("pass hold")


def minutes_away(customer, crew):
    ride_id, target = dispatch_callback(customer)
    body = await_webhook("/dispatch", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    maya = next(driver for driver in body["roster"] if driver["name"] == "Maya")
    assert maya["minutesAway"] == 4, maya
    assert {driver["name"]: driver["minutesAway"] for driver in body["roster"]} == {"Jonah": 6, "Maya": 4, "Priya": 9}
    status, reply = post(
        target,
        {
            "rideId": ride_id,
            "answer": "assign",
            "driverName": "Maya",
            "pickupInMinutes": 3,
            "reason": "Too soon.",
        },
    )
    assert status == 400, (status, reply)
    print("pass minutes away")


def one_retry(customer, crew):
    ride_id = book(customer, note="SILENT", spareMinutes=20)
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["canRetry"] is True, seconds=4)

    def intakes():
        with LOCK:
            return sum(1 for path, item in SEEN if path == "/intake" and item.get("rideId") == ride_id)

    before = intakes()
    burst([lambda: call("POST", f"{customer}/api/rides/{ride_id}/retry", {}) for _ in range(2)])
    time.sleep(0.4)
    assert intakes() == before + 1, (before, intakes())
    print("pass one retry")


def wait_marks(customer, crew):
    from ledger import present

    ride_id = book(customer, note="SILENT", spareMinutes=20)
    slow = wait_for(
        f"{customer}/api/rides/{ride_id}",
        lambda item: item.get("error") == "Grok is taking longer than usual.",
        seconds=3,
    )
    assert slow["canRetry"] is False, slow["canRetry"]
    late = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["canRetry"] is True, seconds=4)
    assert "has not answered" in (late["error"] or ""), late["error"]
    now = time.time()
    boarded = {
        "id": "ride_boarded",
        "status": "boarded",
        "created_at": now - 100,
        "boarded_at": now - 100,
        "dispatch_started_at": None,
        "intake_started_at": now - 100,
        "urgent": 0,
        "error": None,
        "intake_run_id": "ran",
        "dispatch_run_id": None,
    }
    view = present(fake_row(boarded), now)
    assert view["canRetry"] is True, view
    late_run = fake_row(
        {
            "status": "booking",
            "created_at": now - 100,
            "intake_started_at": now - 100,
            "intake_run_id": "ran",
            "error": "The call to Grok failed before a run started.",
        }
    )
    view = present(late_run, now)
    assert "failed before a run started" not in (view["error"] or "")
    assert "has not answered" in (view["error"] or "")
    print("pass wait marks")


def fake_row(over):
    ride = {key: None for key in (
        "id", "status", "created_at", "mood", "destination_id", "destination", "talk", "note",
        "spare_minutes", "route_choice", "urgent", "unsafe_phrase", "driver_brief", "rider_line",
        "driver_name", "pickup_at", "dispatch_reason", "direct_minutes", "scenic_minutes",
        "scenic_extra", "direct_price", "scenic_price", "price", "intake_run_id", "dispatch_run_id",
        "intake_started_at", "boarded_at", "dispatch_started_at", "assigned_at", "accepted_at",
        "started_at", "completed_at", "error", "crew_error", "rider_message", "last_retry_at",
    )}
    ride.update(id="ride_fake", urgent=0, spare_minutes=0, unsafe_phrase=0, direct_minutes=2,
                scenic_minutes=8, scenic_extra=6, direct_price=7, scenic_price=11)
    ride.update(over)
    return ride


def rider_sentence(customer, crew):
    ride_id = book(customer, note="BAD_DRIVER", spareMinutes=20)
    ride = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item.get("crewError"))
    assert "roster" in ride["crewError"]
    assert "roster" not in (ride["error"] or "")
    print("pass rider sentence")


def long_way(customer, crew):
    ride_id = book(customer, spareMinutes=20, talk="Silence", destinationId="union")
    ride = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "assigned")
    assert ride["routeChoice"] == "scenic", ride
    assert ride["price"] == fare(ride["directMinutes"], ride["scenicExtraMinutes"]), ride["price"]
    assert ride["driverName"] == "Maya", ride["driverName"]
    assert ride["driverBrief"].startswith("Two sentences")
    assert "Closest talk" in ride["dispatchReason"]
    assert ride["intakeRunId"] == "test-run"
    assert ride["dispatchRunId"] == "test-run"
    finish(crew, ride_id)
    print("pass long way")


def direct(customer, crew):
    ride_id = book(customer, spareMinutes=0, destinationId="union")
    ride = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "assigned")
    assert ride["routeChoice"] == "direct", ride
    assert ride["price"] == fare(2, 0)
    assert ride["urgent"] is False
    finish(crew, ride_id)
    print("pass direct")


def unsafe(customer, crew):
    ride_id = book(customer, note="I don't feel safe", spareMinutes=30)
    ride = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "assigned")
    assert ride["routeChoice"] == "direct", ride
    assert ride["urgent"] is True
    assert ride["unsafePhrase"] is True
    finish(crew, ride_id)
    print("pass unsafe")


def wrong_token(customer, crew):
    book(customer, note="MANUAL", spareMinutes=20)
    status, body = call("POST", f"{crew}/api/grok/intake/not-a-token", {"rideId": "ride_x"})
    assert status == 403, (status, body)
    print("pass wrong token")


def reused_token(customer, crew):
    book(customer, note="MANUAL", spareMinutes=20)
    deadline = time.time() + 4
    target = None
    while time.time() < deadline and not target:
        time.sleep(0.05)
        with LOCK:
            for path, body in SEEN:
                if path == "/intake" and body.get("note") == "MANUAL" and "callbackUrl" in body:
                    target = body
    if not target:
        raise AssertionError("manual intake webhook did not arrive")
    kind = "intakeWebhook"
    problems = check_fields(kind, target)
    assert not problems, problems
    first = answer(target, "scenic", False)
    status, body = post(target["callbackUrl"], first)
    assert status == 200, (status, body)
    status, again = post(target["callbackUrl"], first)
    assert status == 200 and again["driverBrief"] == first["driverBrief"]
    changed = dict(first)
    changed["driverBrief"] = "A different brief that must not replace the first."
    status, body = post(target["callbackUrl"], changed)
    assert status == 409, (status, body)
    status, saved = call("GET", f"{customer}/api/rides/{target['rideId']}")
    assert saved["driverBrief"] == first["driverBrief"]
    print("pass reused token")


def unknown_driver(customer, crew):
    ride_id = book(customer, note="BAD_DRIVER", spareMinutes=20)
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "dispatching" and item["error"])
    with LOCK:
        codes = [status for note, status in RESULTS if note == "BAD_DRIVER"]
    assert 400 in codes, codes
    ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
    assert ride["driverName"] is None
    print("pass unknown driver")


def past_pickup(customer, crew):
    ride_id = book(customer, note="PAST", spareMinutes=20)
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["error"] and "past" in item["error"])
    ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
    assert ride["driverName"] is None
    assert ride["pickupTime"] is None
    print("pass past pickup")


def scenic_when_unsafe(customer, crew):
    ride_id = book(customer, note="FORCE_SCENIC I don't feel safe", spareMinutes=30)
    deadline = time.time() + 4
    codes = []
    while time.time() < deadline:
        with LOCK:
            codes = [status for note, status in RESULTS if note == "force"]
        if codes:
            break
        time.sleep(0.05)
    assert codes and codes[0] == 400, codes
    ride = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "assigned")
    assert ride["routeChoice"] == "direct", ride
    finish(crew, ride_id)
    print("pass long way refused for unsafe rider")


def never_answers(customer, crew):
    ride_id = book(customer, note="SILENT", spareMinutes=20)
    ride = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["timedOut"] is True, seconds=4)
    assert ride["status"] == "booking"
    assert ride["routeChoice"] is None
    assert ride["canRetry"] is True
    print("pass Grok never answers")


def retry(customer, crew):
    ride_id = book(customer, note="RETRY", spareMinutes=20, talk="Silence")
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["timedOut"] is True, seconds=4)
    status, _ = call("POST", f"{customer}/api/rides/{ride_id}/retry", {})
    assert status == 200, status
    ride = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "assigned")
    assert ride["driverName"] == "Maya"
    finish(crew, ride_id)
    print("pass retry")


def public_host(crew):
    public = f"http://127.0.0.1:{GATE}"
    status, _ = call("GET", f"{public}/")
    assert status == 404, status
    status, _ = call("GET", f"{public}/api/health")
    assert status == 404, status
    status, body = call("POST", f"{public}/api/grok/intake/nope", {"rideId": "x"})
    assert status == 403, (status, body)
    status, body = call("GET", f"{crew}/api/health")
    assert status == 200 and body["role"] == "crew"
    print("pass public host allows only the callback routes")


def fresh_ledger(customer, crew):
    saved = os.environ.get("LEDGER_PATH")
    handle = tempfile.NamedTemporaryFile(prefix="race-", suffix=".sqlite", delete=False)
    handle.close()
    os.unlink(handle.name)
    os.environ["LEDGER_PATH"] = handle.name
    errors = []

    def once():
        try:
            init_ledger()
        except Exception as exc:
            errors.append(repr(exc))

    threads = [threading.Thread(target=once) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    if saved is None:
        os.environ.pop("LEDGER_PATH", None)
    else:
        os.environ["LEDGER_PATH"] = saved
    assert not errors, errors
    print("pass fresh ledger")


class Drip(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path == "/bounce":
            self.send_response(302)
            self.send_header("Location", "http://127.0.0.1/secret")
            self.end_headers()
            return
        body = b'{"runUuid":"late-run"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        for byte in body:
            time.sleep(0.7)
            try:
                self.wfile.write(bytes([byte]))
                self.wfile.flush()
            except Exception:
                return

    def log_message(self, fmt, *args):
        return


def whole_call(customer, crew):
    from office import post_webhook

    port = free_port()
    server = ThreadingHTTPServer(("127.0.0.1", port), Drip)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    started = time.monotonic()
    try:
        post_webhook(f"http://127.0.0.1:{port}/slow", "test-bearer", {"rideId": "ride_x"})
        raise AssertionError("a 14 second trickle was accepted")
    except TimeoutError:
        pass
    elapsed = time.monotonic() - started
    assert elapsed < 9, elapsed
    status, run, _seconds = post_webhook(f"http://127.0.0.1:{port}/bounce", "test-bearer", {"rideId": "ride_x"})
    assert status == 302, status
    assert run is None
    server.shutdown()
    print("pass whole call")


def launcher_stops(customer, crew):
    import launch

    text = (ROOT / "launch.py").read_text()
    assert "range(5)" in text
    assert "failed to parse quick Tunnel ID" in text
    assert "getaddrinfo" in text
    proc = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
    launch.stop([proc])
    proc.wait(timeout=5)
    assert proc.poll() is not None
    print("pass launcher stops")


def contract_shapes(customer, crew):
    from office import missing_words

    assert missing_words("directPrice scenicPrice", ["price"]) == ["price"]
    gaps = routine_gaps()
    assert not gaps, gaps
    problems = []
    with LOCK:
        seen = list(SEEN)
    intake_n = dispatch_n = 0
    for path, body in seen:
        if path == "/intake":
            intake_n += 1
            problems.extend(check_fields("intakeWebhook", body))
        elif path == "/dispatch":
            dispatch_n += 1
            problems.extend(check_fields("dispatchWebhook", body))
            for item in body.get("roster") or []:
                problems.extend(check_fields("rosterItem", item))
    assert intake_n and dispatch_n
    assert not problems, problems[:6]
    assert not check_fields("intakeCallback", answer({"rideId": "ride_x"}, "direct", False))
    assert not check_fields(
        "dispatchCallback",
        {"rideId": "ride_x", "answer": "hold", "driverName": None, "pickupInMinutes": None, "reason": "Nobody is free."},
    )
    print("pass contract")


def desk_fields(customer, crew):
    status, health = call("GET", f"{customer}/api/health")
    assert status == 200 and health.get("crew") == crew, health
    status, _body = call("GET", f"{customer}/kit")
    assert status == 200, status
    status, crew_health = call("GET", f"{crew}/api/health")
    assert status == 200 and crew_health.get("customer") == customer, crew_health
    print("pass desk fields")


def quote(customer):
    status, body = call("GET", f"{customer}/api/catalog")
    union = next(item for item in body["routes"] if item["id"] == "union")
    assert union["directPrice"] == fare(union["directMinutes"], 0)
    assert union["scenicPrice"] == fare(union["directMinutes"], union["scenicExtraMinutes"])
    assert "line" not in union and "direct" not in union
    print("pass prices", status)


if __name__ == "__main__":
    main()
