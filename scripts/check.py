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

from office import BANNED, check_fields, missing_in_text  # noqa: E402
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
        status, _ = post(body["callbackUrl"], answer(body, "scenic", False))
        with LOCK:
            RESULTS.append(("force", status))
        if status == 400:
            post(body["callbackUrl"], answer(body, "direct", True))
        return
    if phrase or body["spareMinutes"] < body["scenicExtraMinutes"]:
        choice = "direct"
        urgent = phrase
    post(body["callbackUrl"], answer(body, choice, urgent))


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
    minutes = 12
    if note == "PAST":
        minutes = -5
    name = "Nobody" if note == "BAD_DRIVER" else pick_driver(body)
    status, _ = post(
        body["callbackUrl"],
        {
            "rideId": body["rideId"],
            "driverName": name,
            "pickupInMinutes": minutes,
            "reason": "Closest talk style among the free drivers.",
        },
    )
    with LOCK:
        RESULTS.append((note or "auto", status))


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
            raw = response.read()
            return response.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as err:
        raw = err.read()
        return err.code, json.loads(raw) if raw else {}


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


def main():
    texts = "\n".join((ROOT / "bot" / name).read_text() for name in ("intake.txt", "dispatch.txt", "standing.txt"))
    missing = missing_in_text(texts)
    if missing:
        raise SystemExit(f"contract names missing from bot text: {missing}")

    stub_port, customer_port, crew_port = free_port(), free_port(), free_port()
    ledger = tempfile.NamedTemporaryFile(prefix="longway-", suffix=".sqlite", delete=False)
    ledger.close()
    stub = ThreadingHTTPServer(("127.0.0.1", stub_port), Stub)
    threading.Thread(target=stub.serve_forever, daemon=True).start()
    env = os.environ.copy()
    env.update(
        {
            "LEDGER_PATH": ledger.name,
            "CUSTOMER_PORT": str(customer_port),
            "CREW_PORT": str(crew_port),
            "PUBLIC_BASE_URL": f"http://127.0.0.1:{crew_port}",
            "PUBLIC_HOST": "grok.test",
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
        run_cases(customer, crew)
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


def run_cases(customer, crew):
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
    status, _ = call("GET", f"{crew}/", host="grok.test")
    assert status == 404, status
    status, _ = call("GET", f"{crew}/api/health", host="grok.test")
    assert status == 404, status
    status, body = call("POST", f"{crew}/api/grok/intake/nope", {"rideId": "x"}, host="grok.test")
    assert status == 403, (status, body)
    status, body = call("GET", f"{crew}/api/health")
    assert status == 200 and body["role"] == "crew"
    print("pass public host allows only the callback routes")


def quote(customer):
    status, body = call("GET", f"{customer}/api/catalog")
    union = next(item for item in body["routes"] if item["id"] == "union")
    assert union["directPrice"] == fare(union["directMinutes"], 0)
    assert union["scenicPrice"] == fare(union["directMinutes"], union["scenicExtraMinutes"])
    assert "line" not in union and "direct" not in union
    print("pass prices", status)


if __name__ == "__main__":
    main()
