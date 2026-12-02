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
from pretend import build_dispatch, build_plan  # noqa: E402

SEEN = []
RESULTS = []
LOCK = threading.Lock()
BANNED_HIT = []
STUB = ""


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
    if note in {"SILENT", "MANUAL"} or note.startswith("MANUAL"):
        return
    if note == "RETRY":
        with LOCK:
            earlier = sum(1 for path, item in SEEN if path == "/intake" and item.get("rideId") == body["rideId"])
        if earlier < 2:
            return
    if note.startswith("FORCE_SCENIC"):
        scenic = answer(body, "scenic", False)
        require_shape("intakeCallback", scenic)
        status, _ = post(body["callbackUrl"], scenic)
        with LOCK:
            RESULTS.append(("force", status))
        if status == 400:
            direct = answer(body, "direct", True)
            require_shape("intakeCallback", direct)
            posted, _ = post(body["callbackUrl"], direct)
            if posted == 200:
                choose_named(body["rideId"], direct["recommend"])
        return
    payload = build_plan(body)
    if payload.get("answer") == "ask":
        post(body["callbackUrl"], payload)
        return
    require_shape("intakeCallback", payload)
    status, _ = post(body["callbackUrl"], payload)
    if status == 200:
        choose_named(body["rideId"], payload["recommend"])


def answer(body, choice, urgent):
    places = body.get("places") or []
    direct = {
        "name": "Straight there",
        "via": [],
        "pitch": "Straight to the door, with the town going by the window.",
    }
    options = [direct]
    recommend = "Straight there"
    if choice == "scenic":
        via = [places[0]["id"]] if places else ["not-sent"]
        options.append(
            {
                "name": "The long way",
                "via": via,
                "pitch": "Out past one place, then on to the door.",
            }
        )
        recommend = "The long way"
    talk = body.get("talk") if body.get("talk") in {"Silence", "A little", "Talk to me"} else "Silence"
    mood = body.get("mood") if isinstance(body.get("mood"), str) and body.get("mood") else "Calm"
    spare = body.get("spareMinutes") if isinstance(body.get("spareMinutes"), int) else 20
    return {
        "rideId": body["rideId"],
        "answer": "options",
        "understood": {"spareMinutes": spare, "mood": mood, "talk": talk},
        "options": options,
        "recommend": recommend,
        "reason": "This matches the time you have.",
        "checked": [
            {
                "fact": "Dry for the next hour (practice)",
                "source": "https://api.weather.gov/gridpoints/DTX/43,29/forecast/hourly",
            }
        ],
        "remembered": "",
        "urgent": urgent,
    }


def choose_named(ride_id, name):
    if not CUSTOMER:
        return 0, {}
    return post(f"{CUSTOMER}/api/rides/{ride_id}/choose", {"name": name})


def reply_dispatch(body):
    note = body.get("note") or ""
    if note in {"SILENT", "MANUAL"} or note.startswith("MANUAL"):
        return
    if note == "BAD_DRIVER":
        payload = dispatch_answer(body, "Nobody", 12, "Closest talk style among the free drivers.")
    elif note == "PAST":
        payload = dispatch_answer(body, "Maya", -5, "Closest talk style among the free drivers.")
    else:
        payload = build_dispatch(body)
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
        "riderLine": "The driver is on the way.",
        "driverBrief": "Meet the rider at the door. The ride is already chosen.",
    }


def pick_driver(body):
    wanted = {"Silence": "Maya", "A little": "Jonah", "Talk to me": "Priya"}.get(body.get("talk"))
    free = [item["name"] for item in body["roster"] if item["available"]]
    if wanted in free:
        return wanted
    return free[0]


def call(method, url, body=None, host=None, headers=None):
    status, _headers, payload = call_head(method, url, body, host, headers)
    return status, payload


def call_head(method, url, body=None, host=None, headers=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    if host:
        req.add_header("Host", host)
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            return response.status, dict(response.headers), read_body(response.read())
    except urllib.error.HTTPError as err:
        return err.code, dict(err.headers), read_body(err.read())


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


def seed_routes():
    """A warm cache so the suite can plan without the public routers."""
    from places import ROSS, UNION, road_points, scenic
    from routing import remember_leg, remember_table, table_chunks

    spots = scenic()
    flat = []
    for place in spots:
        for point in road_points(place):
            flat.append((place, point))
    for chunk, offset in table_chunks(ROSS, UNION, [point for _, point in flat]):
        size = len(chunk)
        matrix = [[None for _ in range(size)] for _ in range(size)]
        matrix[0][1] = 120
        matrix[1][0] = 120
        for index in range(size - 2):
            place = flat[offset + index][0]
            detour = 4 if place["id"] == "union" else 40
            seconds = (detour + 2) * 60
            half = seconds // 2
            matrix[0][index + 2] = half
            matrix[index + 2][1] = seconds - half
        remember_table(chunk, matrix)
    remember_leg(ROSS, UNION, 120, 1100, [ROSS, UNION])
    via = next(place["via"] for place in spots if place["id"] == "union")
    point = (via["lat"], via["lng"])
    remember_leg(ROSS, point, 150, 1200, [ROSS, point])
    remember_leg(point, UNION, 90, 400, [point, UNION])


def book(customer, **fields):
    from places import ROSS, popular

    dest_id = fields.pop("destinationId", "union")
    dest = next(place for place in popular() if place["id"] == dest_id)
    payload = {
        "pickup": {"lat": ROSS[0], "lng": ROSS[1]},
        "destination": {"lat": dest["lat"], "lng": dest["lng"]},
        "answers": {
            "mood": fields.pop("mood", "Calm"),
            "talk": fields.pop("talk", "Silence"),
            "note": fields.pop("note", ""),
            "spareMinutes": fields.pop("spareMinutes", 20),
        },
        "riderKey": fields.pop("riderKey", "rider-test"),
    }
    if fields.get("riderName"):
        payload["riderName"] = fields["riderName"]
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
    os.environ["ROUTING_OFFLINE"] = "1"
    os.environ["PHOTON_OFFLINE"] = "1"
    init_ledger()
    stub = ThreadingHTTPServer(("127.0.0.1", stub_port), Stub)
    threading.Thread(target=stub.serve_forever, daemon=True).start()
    env = os.environ.copy()
    env.update(
        {
            "LEDGER_PATH": ledger.name,
            "CUSTOMER_PORT": str(customer_port),
            "CREW_PORT": str(crew_port),
            "PUBLIC_BASE_URL": f"http://127.0.0.1:{public_port}",
            "CREW_PUBLIC_PORT": str(public_port),
            "SWEEP_SECONDS": "0.4",
            "TUNNEL_PROBE_SECONDS": "30",
            "GROK_INTAKE_WEBHOOK_URL": f"http://127.0.0.1:{stub_port}/intake",
            "GROK_INTAKE_BEARER": "test-bearer",
            "GROK_DISPATCH_WEBHOOK_URL": f"http://127.0.0.1:{stub_port}/dispatch",
            "GROK_DISPATCH_BEARER": "test-bearer",
            "WAIT_LIMIT_SECONDS": "1",
            "ROUTING_OFFLINE": "1",
            "PHOTON_OFFLINE": "1",
        }
    )
    seed_routes()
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
        global GATE, STUB, CUSTOMER
        GATE = public_port
        STUB = f"http://127.0.0.1:{stub_port}"
        CUSTOMER = customer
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
CUSTOMER = ""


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
        ("routine text", routine_text),
        ("refusal shape", refusal_shape),
        ("retry only helps", retry_only_helps),
        ("slow ack", slow_ack),
        ("one release", one_release),
        ("held ride", held_ride),
        ("office offline", office_offline),
        ("run record", run_record),
        ("launch env", launch_env),
        ("fresh attempt", fresh_attempt),
        ("raised call", raised_call),
        ("keep assignment", keep_assignment),
        ("late refusal", late_refusal),
        ("hold sentence", hold_sentence),
        ("exact callback", exact_callback),
        ("body limits", body_limits),
        ("callback port", callback_port),
        ("new flow", new_flow),
        ("repair answer", repair_answers),
        ("tunnel heal", tunnel_heals),
        ("speech lines", speech_lines),
        ("shown trips", shown_trips),
        ("fresh routes", fresh_routes),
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
        ("note", "I don't\u200b feel safe"),
        ("note", "I don't\u00ad feel safe"),
        ("note", "\uff29 don't feel safe"),
        ("note", "I don\u201bt feel safe"),
        ("note", "I don\uff07t feel safe"),
        ("note", "I don\u2032t feel safe"),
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
    payload = answer(intake, "direct", False)
    status, reply = post(intake["callbackUrl"], payload)
    assert status == 200, (status, reply)
    status, reply = choose_named(ride_id, payload["recommend"])
    assert status == 200, (status, reply)
    body = await_webhook("/dispatch", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    return ride_id, body["callbackUrl"]


def one_token(customer, crew):
    ride_id = book(customer, note="MANUAL", spareMinutes=20)
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    payload = answer(intake, "scenic", False)
    burst([lambda: post(intake["callbackUrl"], payload) for _ in range(3)])
    choose_named(ride_id, payload["recommend"])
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
        results = burst(
            [
                lambda action=action: call("PATCH", f"{crew}/api/jobs/{ride_id}", {"action": action})
                for _ in range(2)
            ]
        )
        for status, body in results:
            assert status == 200 and body["status"] == nxt, (action, status, body)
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
    assert status == 404, (status, body)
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
    before = seen_count("/dispatch", ride_id)
    finish(crew, taken[0])
    again = await_webhook("/dispatch", lambda item, ride_id=ride_id: item.get("rideId") == ride_id and item.get("callbackUrl") != target)
    assert seen_count("/dispatch", ride_id) == before + 1, seen_count("/dispatch", ride_id) - before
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
    assigned = seen_count("/dispatch", ride_id)
    time.sleep(0.3)
    assert seen_count("/dispatch", ride_id) == assigned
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
    assert view["canRetry"] is False, view
    assert view["crewCanRetry"] is True, view
    failed = "The call to Grok failed before a run started."
    late_run = fake_row(
        {
            "status": "booking",
            "created_at": now - 100,
            "intake_started_at": now - 100,
            "intake_run_id": "ran",
            "error": failed,
            "rider_message": failed,
            "crew_error": failed,
        }
    )
    view = present(late_run, now)
    assert "failed before a run started" in (view["error"] or ""), view["error"]
    assert view["crewError"] == failed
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
    assert ride["driverBrief"]
    assert ride["riderLine"]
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
    assert status == 200 and again["riderLine"] == first["reason"]
    changed = dict(first)
    changed["reason"] = "A different reason that must not replace the first."
    status, body = post(target["callbackUrl"], changed)
    assert status == 409, (status, body)
    status, saved = call("GET", f"{customer}/api/rides/{target['rideId']}")
    assert saved["riderLine"] == first["reason"]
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
    ride = wait_for(
        f"{customer}/api/rides/{ride_id}",
        lambda item: bool(item.get("crewError") and "past" in item["crewError"]),
    )
    assert ride["error"] == "The office is sorting out your ride.", ride["error"]
    assert ride["canRetry"] is False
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
    assert ride["status"] == "planning"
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
    assert status == 404, (status, body)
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
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length:
            self.rfile.read(length)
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

    seen = []

    def work(started):
        proc = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"], start_new_session=True)
        started.append(proc)
        seen.append(proc)
        raise SystemExit("forced")

    try:
        launch.supervise(work)
    except SystemExit as exc:
        assert str(exc) == "forced"
    else:
        raise AssertionError("the forced failure did not leave launch")
    seen[0].wait(timeout=5)
    assert seen[0].poll() is not None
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
        {
            "rideId": "ride_x",
            "answer": "hold",
            "driverName": None,
            "pickupInMinutes": None,
            "reason": "Nobody is free.",
            "riderLine": "We're still finding a driver.",
            "driverBrief": None,
        },
    )
    print("pass contract")


def desk_fields(customer, crew):
    status, health = call("GET", f"{customer}/api/health")
    assert status == 200 and health.get("crew") == crew, health
    status, _body = call("GET", f"{customer}/kit")
    assert status == 404, status
    status, crew_health = call("GET", f"{crew}/api/health")
    assert status == 200 and crew_health.get("customer") == customer, crew_health
    name = "ride.example.ts.net"
    forwarded = {"X-Forwarded-Host": name, "X-Forwarded-Proto": "https"}
    status, headers, body = call_head(
        "GET", f"{customer}/api/health", headers={**forwarded, "Origin": f"https://{name}"}
    )
    assert status == 200 and body.get("crew") == f"https://{name}:8443", body
    assert headers.get("Access-Control-Allow-Origin") == f"https://{name}"
    status, headers, body = call_head(
        "GET",
        f"{customer}/api/health",
        headers={**forwarded, "Origin": f"https://{name}:8443"},
    )
    assert headers.get("Access-Control-Allow-Origin") == f"https://{name}:8443"
    status, headers, body = call_head(
        "GET",
        f"{crew}/api/health",
        headers={
            "X-Forwarded-Host": f"{name}:8443",
            "X-Forwarded-Proto": "https",
            "Origin": f"https://{name}",
        },
    )
    assert body.get("customer") == f"https://{name}", body
    assert headers.get("Access-Control-Allow-Origin") == f"https://{name}"
    status, headers, _body = call_head(
        "GET",
        f"{customer}/api/health",
        headers={**forwarded, "Origin": "https://evil.example"},
    )
    assert not headers.get("Access-Control-Allow-Origin")
    status, headers, _body = call_head(
        "GET", f"{customer}/api/health", headers={"Origin": "http://127.0.0.1:9999"}
    )
    assert headers.get("Access-Control-Allow-Origin") == "http://127.0.0.1:9999"
    import launch

    assert launch.unknown_arguments(["--phone"]) == []
    assert launch.unknown_arguments(["--phone-off"]) == []
    assert launch.unknown_arguments(["--practice", "--phone"]) == []
    assert launch.unknown_arguments(["--bogus"]) == ["--bogus"]
    print("pass desk fields")


def seen_count(path, ride_id):
    with LOCK:
        return sum(1 for item_path, body in SEEN if item_path == path and body.get("rideId") == ride_id)


def routine_text(customer, crew):
    intake = (ROOT / "bot" / "intake.txt").read_text()
    dispatch = (ROOT / "bot" / "dispatch.txt").read_text()
    standing = (ROOT / "bot" / "standing.txt").read_text()
    readme = (ROOT / "README.md").read_text()
    assert not intake.startswith("Update your routine"), intake.splitlines()[0]
    assert not dispatch.startswith("Create a webhook"), dispatch.splitlines()[0]
    assert "Webhook panel" not in dispatch
    assert "There is no formula." in intake
    assert "https://api.weather.gov/gridpoints/DTX/43,29/forecast/hourly" in intake
    assert "/workspace/the-long-way/conditions.json" in intake
    assert "/workspace/the-long-way/riders/" in intake
    assert "Do not state prices or minutes." in intake
    assert 'set "answer" to "hold"' in dispatch
    assert "driverBrief" in dispatch
    assert "/workspace/the-long-way/riders/" in dispatch
    assert "minutesAway up to 240" in dispatch
    assert "required for a hold too" in dispatch
    assert "Do not rewrite it" not in dispatch
    assert "If rideId or callbackUrl is missing, stop." in dispatch
    assert "wait for a driver" in standing.lower()
    assert "Replace the whole instruction of this routine with the text below." in readme
    for line in (
        "the Bot's name at the top of the chat",
        "Details",
        "the routine",
        "Edit",
        "click at the end of the text that appears in the message box",
        "paste",
        "send",
    ):
        assert line in readme, line
    print("pass routine text")


def refusal_shape(customer, crew):
    ride_id, target = dispatch_callback(customer)
    status, body = post(
        target,
        {"rideId": ride_id, "driverName": "Maya", "pickupInMinutes": 4, "reason": "Last night's shape."},
    )
    assert status == 400, (status, body)
    text = json.dumps(body)
    for word in ("answer", "assign", "hold"):
        assert word in text, (word, body)
    assert "expected" in body, body
    for name in ("Maya", "Jonah", "Priya"):
        call("POST", f"{crew}/api/drivers/{name}", {"shift": "off"})
    try:
        held_id, held_target = dispatch_callback(customer)
        status, body = post(held_target, {"rideId": held_id, "answer": "hold", "reason": "Nobody is free."})
        assert status == 200, (status, body)
        ride = call("GET", f"{customer}/api/rides/{held_id}")[1]
        assert ride["status"] == "holding", ride["status"]
    finally:
        for name in ("Maya", "Jonah", "Priya"):
            call("POST", f"{crew}/api/drivers/{name}", {"shift": "free"})
    print("pass refusal shape")


def retry_only_helps(customer, crew):
    ride_id, _target = dispatch_callback(customer)
    late = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["timedOut"] is True, seconds=4)
    assert late["canRetry"] is False, late["canRetry"]
    assert late.get("crewCanRetry") is True, late
    status, body = call("POST", f"{customer}/api/rides/{ride_id}/retry", {})
    assert status == 409, (status, body)
    ride_id = book(customer, note="BAD_DRIVER", spareMinutes=20)
    refused = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item.get("crewError"))
    assert refused["error"] == "The office is sorting out your ride.", refused["error"]
    assert refused["canRetry"] is False, refused["canRetry"]
    assert refused["crewCanRetry"] is True
    ride_id = book(customer, note="SILENT", spareMinutes=20)
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["canRetry"] is True, seconds=4)
    results = burst([lambda: call("POST", f"{customer}/api/rides/{ride_id}/retry", {}) for _ in range(2)])
    codes = sorted(item[0] for item in results)
    assert 200 in codes, results
    saved = next(item[1] for item in results if item[1].get("canRetry") is False)
    assert saved["status"] == "planning"
    print("pass retry only helps")


def slow_ack(customer, crew):
    from calls import fire_intake_for
    from ledger import create_ride, get_ride, present

    class Hold(BaseHTTPRequestHandler):
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            if length:
                self.rfile.read(length)
            time.sleep(12)
            raw = b'{"runUuid":"late-ack"}'
            self.send_response(200)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, fmt, *args):
            return

    port = free_port()
    server = ThreadingHTTPServer(("127.0.0.1", port), Hold)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    saved = {key: os.environ.get(key) for key in ("GROK_INTAKE_WEBHOOK_URL", "GROK_INTAKE_BEARER", "PUBLIC_BASE_URL", "WAIT_LIMIT_SECONDS")}
    os.environ["GROK_INTAKE_WEBHOOK_URL"] = f"http://127.0.0.1:{port}/intake"
    os.environ["GROK_INTAKE_BEARER"] = "test-bearer"
    os.environ["PUBLIC_BASE_URL"] = f"http://127.0.0.1:{GATE}"
    try:
        ride = create_ride(
            {
                "mood": "Calm",
                "destination_id": "union",
                "destination": "Union",
                "talk": "Silence",
                "note": "SLOW",
                "unsafe": False,
                "spare_minutes": 20,
                "direct_minutes": 2,
                "scenic_minutes": 8,
                "scenic_extra": 6,
                "direct_price": 7,
                "scenic_price": 11,
            }
        )
        fire_intake_for(ride["id"], ["Union"])
        stored = get_ride(ride["id"])
        assert stored["error"] != "The call to Grok failed before a run started.", stored["error"]
        assert stored["crew_error"] == "Grok did not acknowledge within 8 seconds; a run may have started", stored["crew_error"]
        os.environ["WAIT_LIMIT_SECONDS"] = "45"
        view = present(get_ride(ride["id"]))
        assert view["canRetry"] is False, view["canRetry"]
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        server.shutdown()
    print("pass slow ack")


def one_release(customer, crew):
    from ledger import connect

    for name in ("Maya", "Jonah", "Priya"):
        call("POST", f"{crew}/api/drivers/{name}", {"shift": "off"})
    held_id, target = dispatch_callback(customer)
    status, body = post(
        target,
        {"rideId": held_id, "answer": "hold", "driverName": None, "pickupInMinutes": None, "reason": "Nobody is free."},
    )
    assert status == 200, (status, body)
    with connect() as conn:
        conn.execute("UPDATE drivers SET shift = 'free', busy_until = NULL WHERE name = 'Maya'")
    before = seen_count("/dispatch", held_id)
    burst([lambda: call("POST", f"{crew}/api/drivers/Maya", {"shift": "free"}) for _ in range(3)])
    time.sleep(0.4)
    assert seen_count("/dispatch", held_id) == before, seen_count("/dispatch", held_id) - before
    with connect() as conn:
        conn.execute("UPDATE rides SET status = 'completed', completed_at = ? WHERE id = ?", (time.time(), held_id))
    for _ in range(3):
        for name in ("Jonah", "Priya"):
            call("POST", f"{crew}/api/drivers/{name}", {"shift": "off"})
        maya = book(customer, talk="Silence", spareMinutes=20)
        wait_for(f"{customer}/api/rides/{maya}", lambda item: item["status"] == "assigned")
        call("PATCH", f"{crew}/api/jobs/{maya}", {"action": "accept"})
        call("PATCH", f"{crew}/api/jobs/{maya}", {"action": "start"})
        held_id, target = dispatch_callback(customer)
        status, _ = post(
            target,
            {"rideId": held_id, "answer": "hold", "driverName": None, "pickupInMinutes": None, "reason": "Nobody is free."},
        )
        assert status == 200, status
        before = seen_count("/dispatch", held_id)
        burst(
            [
                lambda: call("PATCH", f"{crew}/api/jobs/{maya}", {"action": "complete"}),
                lambda: call("POST", f"{crew}/api/drivers/Jonah", {"shift": "free"}),
            ]
        )
        deadline = time.time() + 2
        while time.time() < deadline and seen_count("/dispatch", held_id) < before + 1:
            time.sleep(0.05)
        time.sleep(0.3)
        assert seen_count("/dispatch", held_id) == before + 1, seen_count("/dispatch", held_id) - before
        call("POST", f"{crew}/api/drivers/Priya", {"shift": "free"})
        ride = call("GET", f"{customer}/api/rides/{held_id}")[1]
        if ride["status"] in {"assigned", "accepted", "started"}:
            finish(crew, held_id)
        elif ride["status"] == "holding":
            with connect() as conn:
                conn.execute("UPDATE rides SET status = 'completed' WHERE id = ?", (held_id,))
    for name in ("Maya", "Jonah", "Priya"):
        call("POST", f"{crew}/api/drivers/{name}", {"shift": "free"})
    print("pass one release")


def held_ride(customer, crew):
    from ledger import connect

    ride_id, target = dispatch_callback(customer)
    status, body = post(
        target,
        {"rideId": ride_id, "answer": "hold", "driverName": None, "pickupInMinutes": None, "reason": "Nobody is free."},
    )
    assert status == 400, (status, body)
    assert "is available" in json.dumps(body), body
    for name in ("Maya", "Jonah", "Priya"):
        call("POST", f"{crew}/api/drivers/{name}", {"shift": "off"})
    try:
        held_id, held_target = dispatch_callback(customer)
        status, _ = post(
            held_target,
            {"rideId": held_id, "answer": "hold", "reason": "Nobody is free."},
        )
        assert status == 200, status
        with connect() as conn:
            conn.execute(
                "UPDATE drivers SET shift = 'busy', busy_until = ? WHERE name = 'Maya'",
                (time.time() - 1,),
            )
        before = seen_count("/dispatch", held_id)
        deadline = time.time() + 3
        while time.time() < deadline and seen_count("/dispatch", held_id) == before:
            time.sleep(0.1)
        assert seen_count("/dispatch", held_id) == before + 1, seen_count("/dispatch", held_id) - before
    finally:
        for name in ("Maya", "Jonah", "Priya"):
            call("POST", f"{crew}/api/drivers/{name}", {"shift": "free"})
    for name in ("Maya", "Jonah", "Priya"):
        call("POST", f"{crew}/api/drivers/{name}", {"shift": "off"})
    try:
        held_id, held_target = dispatch_callback(customer)
        post(held_target, {"rideId": held_id, "answer": "hold", "reason": "Nobody is free."})
        wait_for(f"{crew}/api/jobs/{held_id}", lambda item: item.get("crewCanRetry") is True, seconds=4)
        status, body = call("POST", f"{crew}/api/jobs/{held_id}/retry", {})
        assert status == 200, (status, body)
        status, body = call("POST", f"{customer}/api/rides/{held_id}/retry", {})
        assert status == 409, (status, body)
    finally:
        for name in ("Maya", "Jonah", "Priya"):
            call("POST", f"{crew}/api/drivers/{name}", {"shift": "free"})
    print("pass held ride")


def office_offline(customer, crew):
    probe_port, grok_port = free_port(), free_port()
    customer_port, crew_port, gate_port = free_port(), free_port(), free_port()
    ledger = tempfile.NamedTemporaryFile(prefix="tunnel-", suffix=".sqlite", delete=False)
    ledger.close()

    class Flip(BaseHTTPRequestHandler):
        down = True
        posts = []

        def do_GET(self):
            code = 500 if Flip.down else 405 if self.path.startswith("/api/grok/intake/probe") else 404
            self.send_response(code)
            self.end_headers()

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0") or 0)
            if length:
                self.rfile.read(length)
            Flip.posts.append(self.path)
            self.send_response(200)
            self.end_headers()

        def log_message(self, fmt, *args):
            return

    class Quiet(BaseHTTPRequestHandler):
        hits = []

        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0") or 0)
            raw = self.rfile.read(length) if length else b"{}"
            Quiet.hits.append((self.path, json.loads(raw)))
            body = b'{"runUuid":"offline-run"}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, fmt, *args):
            return

    Flip.down = True
    Flip.posts = []
    Quiet.hits = []
    flip = ThreadingHTTPServer(("127.0.0.1", probe_port), Flip)
    grok = ThreadingHTTPServer(("127.0.0.1", grok_port), Quiet)
    threading.Thread(target=flip.serve_forever, daemon=True).start()
    threading.Thread(target=grok.serve_forever, daemon=True).start()
    env = os.environ.copy()
    env.update(
        {
            "LEDGER_PATH": ledger.name,
            "CUSTOMER_PORT": str(customer_port),
            "CREW_PORT": str(crew_port),
            "CREW_PUBLIC_PORT": str(gate_port),
            "PUBLIC_BASE_URL": f"http://127.0.0.1:{probe_port}",
            "GROK_INTAKE_WEBHOOK_URL": f"http://127.0.0.1:{grok_port}/intake",
            "GROK_INTAKE_BEARER": "test-bearer",
            "GROK_DISPATCH_WEBHOOK_URL": f"http://127.0.0.1:{grok_port}/dispatch",
            "GROK_DISPATCH_BEARER": "test-bearer",
            "TUNNEL_PROBE_SECONDS": "0.3",
            "TUNNEL_STALE_SECONDS": "90",
            "WAIT_LIMIT_SECONDS": "30",
            "ROUTING_OFFLINE": "1",
            "PHOTON_OFFLINE": "1",
        }
    )
    saved_path = os.environ.get("LEDGER_PATH")
    os.environ["LEDGER_PATH"] = ledger.name
    init_ledger()
    seed_routes()
    if saved_path is None:
        os.environ.pop("LEDGER_PATH", None)
    else:
        os.environ["LEDGER_PATH"] = saved_path
    local_customer = f"http://127.0.0.1:{customer_port}"
    local_crew = f"http://127.0.0.1:{crew_port}"
    children = [
        subprocess.Popen([sys.executable, "-u", "customer.py"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT),
        subprocess.Popen([sys.executable, "-u", "crew.py"], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT),
    ]
    try:
        wait_for(f"{local_crew}/api/health", lambda body: "tunnel" in body, seconds=4)
        time.sleep(1)
        _status, health = call("GET", f"{local_crew}/api/health")
        assert health["tunnel"]["ok"] is False, health["tunnel"]
        from places import ROSS, popular

        union = next(place for place in popular() if place["id"] == "union")
        offline_body = {
            "pickup": {"lat": ROSS[0], "lng": ROSS[1]},
            "destination": {"lat": union["lat"], "lng": union["lng"]},
            "answers": {"mood": "Calm", "talk": "Silence", "note": "", "spareMinutes": 0},
            "riderKey": "offline-rider",
        }
        status, body = call("POST", f"{local_customer}/api/rides", offline_body)
        assert body.get("error") == "The office is offline right now. Try again in a minute.", (status, body)
        _status, listed = call("GET", f"{local_customer}/api/rides")
        assert listed["rides"] == [], listed
        Flip.down = False
        wait_for(f"{local_crew}/api/health", lambda item: item.get("tunnel", {}).get("ok") is True, seconds=3)
        online_body = dict(offline_body)
        online_body["answers"] = {"mood": "Calm", "talk": "Silence", "note": "MANUAL", "spareMinutes": 20}
        status, ride = call("POST", f"{local_customer}/api/rides", online_body)
        assert status == 201, (status, ride)
        deadline = time.time() + 3
        while time.time() < deadline and not any(path == "/intake" for path, _body in Quiet.hits):
            time.sleep(0.05)
        intake = next(item for path, item in Quiet.hits if path == "/intake")
        token = intake["callbackUrl"].rstrip("/").rsplit("/", 1)[-1]
        Flip.down = True
        time.sleep(1)
        before = sum(1 for path, _item in Quiet.hits if path == "/dispatch")
        planned = answer(intake, "direct", False)
        status, _reply = post(f"{local_crew}/api/grok/intake/{token}", planned)
        assert status == 200, status
        status, _reply = post(
            f"{local_customer}/api/rides/{intake['rideId']}/choose",
            {"name": planned["recommend"]},
        )
        assert status == 200, status
        time.sleep(0.6)
        assert sum(1 for path, _item in Quiet.hits if path == "/dispatch") == before
        Flip.down = False
        deadline = time.time() + 3
        while time.time() < deadline and sum(1 for path, _item in Quiet.hits if path == "/dispatch") == before:
            time.sleep(0.05)
        assert sum(1 for path, _item in Quiet.hits if path == "/dispatch") == before + 1
        customer_health = call("GET", f"{local_customer}/api/health")[1]
        assert "tunnel" in customer_health
        saved_ledger = os.environ.get("LEDGER_PATH")
        os.environ["LEDGER_PATH"] = ledger.name
        try:
            from ledger import present as show_ride
            from ledger import save_tunnel

            save_tunnel(False, 500, time.time(), 2)
            now = time.time()
            view = show_ride(
                fake_row(
                    {
                        "status": "booking",
                        "created_at": now - 100,
                        "intake_started_at": now - 100,
                        "intake_run_id": "ran",
                    }
                ),
                now,
            )
            assert view["error"] == "Grok cannot reach us", view["error"]
        finally:
            if saved_ledger is None:
                os.environ.pop("LEDGER_PATH", None)
            else:
                os.environ["LEDGER_PATH"] = saved_ledger
    finally:
        for child in children:
            child.terminate()
        flip.shutdown()
        grok.shutdown()
        os.unlink(ledger.name)
    print("pass office offline")


def run_record(customer, crew):
    status, before = call("GET", f"{customer}/api/tonight")
    assert status == 200, (status, before)
    for key in ("ridesTonight", "runsTonight", "medianSecondsToAnswer", "lastAssignmentSeconds"):
        assert key in before, before
    ride_id = book(customer, note="SILENT", spareMinutes=20)
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item.get("intakeRunId"), seconds=4)
    mid = call("GET", f"{customer}/api/tonight")[1]
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["canRetry"] is True, seconds=4)
    call("POST", f"{customer}/api/rides/{ride_id}/retry", {})
    time.sleep(0.4)
    after = call("GET", f"{customer}/api/tonight")[1]
    assert after["runsTonight"] >= mid["runsTonight"] + 1, (mid, after)
    assert after["runsTonight"] >= before["runsTonight"] + 2, (before, after)
    ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
    assert ride["intakeRunId"]
    print("pass run record")


def launch_env(customer, crew):
    import launch

    env = launch.app_env()
    assert "PUBLIC_BASE_URL" not in env
    assert env["CREW_PUBLIC_PORT"] == "8644"
    folder = tempfile.TemporaryDirectory()
    path = Path(folder.name) / "sample.env"
    path.write_text("KEEP_ME=yes\nPUBLIC_BASE_URL=http://old\n")
    errors = []

    def write():
        for _ in range(40):
            launch.write_public("http://127.0.0.1/new", path)

    def read():
        for _ in range(40):
            text = path.read_text()
            if text and "KEEP_ME=yes" not in text:
                errors.append(text)

    threads = [threading.Thread(target=write) for _ in range(4)] + [threading.Thread(target=read) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    folder.cleanup()
    assert not errors, errors[:1]
    print("pass launch env")


def fresh_attempt(customer, crew):
    from ledger import connect

    failed = "The call to Grok failed before a run started."
    ride_id = book(customer, note="SILENT", spareMinutes=20)
    wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["canRetry"] is True, seconds=4)
    with connect() as conn:
        conn.execute(
            "UPDATE rides SET error = ?, crew_error = ?, rider_message = ? WHERE id = ?",
            (failed, failed, failed, ride_id),
        )
    before = seen_count("/intake", ride_id)
    status, _body = call("POST", f"{customer}/api/rides/{ride_id}/retry", {})
    assert status == 200, status
    deadline = time.time() + 2
    while time.time() < deadline and seen_count("/intake", ride_id) == before:
        time.sleep(0.05)
    ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
    assert failed not in (ride["error"] or ""), ride["error"]
    assert not ride["crewError"], ride["crewError"]
    print("pass fresh attempt")


def raised_call(customer, crew):
    from calls import spawn
    from ledger import create_ride, get_ride, update_ride

    failed = "The call to Grok failed before a run started."
    ride = create_ride(
        {
            "mood": "Calm",
            "destination_id": "union",
            "destination": "Union",
            "talk": "Silence",
            "note": "",
            "unsafe": False,
            "spare_minutes": 0,
            "direct_minutes": 2,
            "scenic_minutes": 8,
            "scenic_extra": 6,
            "direct_price": 7,
            "scenic_price": 11,
        }
    )
    update_ride(ride["id"], intake_run_id="earlier-run")

    def boom(ride_id):
        raise ConnectionResetError("reset")

    spawn(boom, ride["id"])
    deadline = time.time() + 2
    stored = get_ride(ride["id"])
    while time.time() < deadline:
        stored = get_ride(ride["id"])
        if stored["crew_error"] == failed and stored["rider_message"] == failed:
            break
        time.sleep(0.05)
    assert stored["error"] == failed, stored["error"]
    assert stored["crew_error"] == failed
    assert stored["rider_message"] == failed
    print("pass raised call")


def keep_assignment(customer, crew):
    from calls import fire_dispatch
    from ledger import get_ride

    saved = {key: os.environ.get(key) for key in ("GROK_DISPATCH_WEBHOOK_URL", "GROK_DISPATCH_BEARER", "PUBLIC_BASE_URL")}
    os.environ["GROK_DISPATCH_WEBHOOK_URL"] = STUB + "/dispatch"
    os.environ["GROK_DISPATCH_BEARER"] = "test-bearer"
    os.environ["PUBLIC_BASE_URL"] = f"http://127.0.0.1:{GATE}"
    try:
        for _ in range(5):
            ride_id, target = dispatch_callback(customer)
            status, body = post(
                target,
                {
                    "rideId": ride_id,
                    "answer": "assign",
                    "driverName": "Maya",
                    "pickupInMinutes": 4,
                    "reason": "Assigned before the retry.",
                },
            )
            assert status == 200, (status, body)
            fire_dispatch(ride_id)
            stored = get_ride(ride_id)
            assert stored["status"] == "assigned", stored["status"]
            assert stored["driver_name"] == "Maya", stored["driver_name"]
            finish(crew, ride_id)
    finally:
        for key, value in saved.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
    print("pass keep assignment")


def late_refusal(customer, crew):
    from ledger import connect

    ride_id, target = dispatch_callback(customer)
    with connect() as conn:
        conn.execute(
            "UPDATE rides SET status = 'assigned', driver_name = 'Maya', assigned_at = ? WHERE id = ?",
            (time.time(), ride_id),
        )
    status, _body = post(
        target,
        {"rideId": ride_id, "driverName": "Maya", "pickupInMinutes": 4, "reason": "Late and incomplete."},
    )
    assert status == 409, status
    ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
    assert ride["status"] == "assigned", ride["status"]
    assert not ride["crewError"], ride["crewError"]
    with connect() as conn:
        conn.execute("UPDATE rides SET status = 'completed', completed_at = ? WHERE id = ?", (time.time(), ride_id))
    print("pass late refusal")


def hold_sentence(customer, crew):
    for name in ("Maya", "Jonah", "Priya"):
        call("POST", f"{crew}/api/drivers/{name}", {"shift": "off"})
    try:
        ride_id, target = dispatch_callback(customer)
        status, body = post(target, {"rideId": ride_id, "answer": "hold", "reason": "Nobody is free."})
        assert status == 200, (status, body)
        rider = call("GET", f"{customer}/api/rides/{ride_id}")[1]
        crew_view = call("GET", f"{crew}/api/jobs/{ride_id}")[1]
        assert rider["riderLine"]
        assert rider["dispatchReason"] is None, rider["dispatchReason"]
        assert crew_view["dispatchReason"] == "Nobody is free.", crew_view["dispatchReason"]
    finally:
        for name in ("Maya", "Jonah", "Priya"):
            call("POST", f"{crew}/api/drivers/{name}", {"shift": "free"})
    print("pass hold sentence")


def exact_callback(customer, crew):
    token = "a" * 24
    public = f"http://127.0.0.1:{GATE}"
    status, _body = call("POST", f"{public}/api/grok/intake//{token}", {"rideId": "x"})
    assert status == 404, status
    status, _body = call("POST", f"{public}/api/grok/dispatch/{token}/extra", {"rideId": "x"})
    assert status == 404, status
    text = (ROOT / "logs" / "check-crew.log").read_text(errors="replace")
    assert token not in text, "token printed"
    status, _body = call("POST", f"{public}/api/grok/intake/{'b' * 24}", {"rideId": "x"})
    assert status == 403, status
    status, _body = call("GET", f"{public}/api/grok/intake/probe")
    assert status == 405, status
    print("pass exact callback")


def body_limits(customer, crew):
    token = "c" * 24
    sock = socket.create_connection(("127.0.0.1", GATE))
    sock.settimeout(2)
    request = (
        f"POST /api/grok/intake/{token} HTTP/1.1\r\n"
        "Host: 127.0.0.1\r\n"
        "Content-Length: -1\r\n"
        "Content-Type: application/json\r\n"
        "\r\n"
    ).encode() + b'{"rideId":"ride_x"}'
    started = time.monotonic()
    sock.sendall(request)
    data = b""
    try:
        while b"\r\n\r\n" not in data:
            chunk = sock.recv(1024)
            if not chunk:
                break
            data += chunk
    finally:
        sock.close()
    assert b" 400 " in data, data[:180]
    assert time.monotonic() - started < 2

    sock = socket.create_connection(("127.0.0.1", GATE))
    sock.settimeout(15)
    sock.sendall(
        (
            f"POST /api/grok/intake/{token} HTTP/1.1\r\n"
            "Host: 127.0.0.1\r\n"
            "Content-Length: 1000\r\n"
            "\r\n"
        ).encode()
        + b"x"
    )
    started = time.monotonic()
    try:
        sock.recv(200)
    except socket.timeout:
        pass
    elapsed = time.monotonic() - started
    sock.close()
    assert elapsed < 12, elapsed
    print("pass body limits")


def callback_port(customer, crew):
    ride_id = book(customer, note="MANUAL", spareMinutes=20)
    body = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    assert body["callbackUrl"].startswith(f"http://127.0.0.1:{GATE}/api/grok/intake/"), body["callbackUrl"]
    status, reply = post(body["callbackUrl"], answer(body, "direct", False))
    assert status == 200, (status, reply)
    print("pass callback port")


def _union_via():
    from places import scenic

    via = next(place["via"] for place in scenic() if place["id"] == "union")
    return (via["lat"], via["lng"])


def _options(body, name, via, urgent=False):
    payload = answer(body, "direct", urgent)
    if via is not None:
        payload["options"].append(
            {"name": name, "via": via, "pitch": "Out along the water, then back toward the door."}
        )
        payload["recommend"] = name
    return payload


def _points_of(place):
    return [(via["lat"], via["lng"]) for via in place["vias"]]


def _near(left, right):
    return abs(left[0] - right[0]) < 1e-9 and abs(left[1] - right[1]) < 1e-9


def _seed_choice(origin, dest, spots, seconds_for):
    from routing import remember_table, table_chunks

    flat = []
    for place in spots:
        for point in _points_of(place):
            flat.append((place, point))
    for chunk, offset in table_chunks(origin, dest, [point for _, point in flat]):
        size = len(chunk)
        matrix = [[None for _ in range(size)] for _ in range(size)]
        matrix[0][1] = 600
        matrix[1][0] = 600
        for index in range(size - 2):
            place, point = flat[offset + index]
            seconds = seconds_for(place, point)
            if seconds is None:
                continue
            half = seconds // 2
            matrix[0][index + 2] = half
            matrix[index + 2][1] = seconds - half
        remember_table(chunk, matrix)


def _straight(a, b, seconds=300):
    from routing import remember_leg

    remember_leg(a, b, seconds, 2000, [a, b])


def _ride_points():
    """Ross to Duderstadt offers no cached turnaround, and the bridge uses a different point each way."""
    from calls import offer_places
    from places import DUDERSTADT, ROSS, scenic
    from plan import decide
    from routing import cached_via, remember_leg

    spots = scenic()
    huron = next(place for place in spots if place["id"] == "huron-parkway")
    huron_points = _points_of(huron)
    assert len(huron_points) >= 2, huron["id"]
    north_point, south_point = huron_points[0], huron_points[1]
    geddes_points = _points_of(next(place for place in spots if place["id"] == "geddes-river"))
    gallup_points = _points_of(next(place for place in spots if place["id"] == "gallup"))

    def north_seconds(place, point):
        if place["id"] == "geddes-river":
            return 720
        if place["id"] == "gallup":
            return 900
        if place["id"] == "huron-parkway" and _near(point, north_point):
            return 780
        if place["id"] == "huron-parkway":
            return 1500
        return None

    def south_seconds(place, point):
        if place["id"] == "huron-parkway" and _near(point, south_point):
            return 780
        if place["id"] == "huron-parkway":
            return 1500
        return None

    _seed_choice(ROSS, DUDERSTADT, spots, north_seconds)
    _seed_choice(DUDERSTADT, ROSS, spots, south_seconds)
    for point in gallup_points:
        remember_leg(ROSS, point, 400, 2000, [ROSS, (ROSS[0] + 0.004, ROSS[1]), ROSS, point])
        _straight(point, DUDERSTADT, 200)
    for point in geddes_points:
        _straight(ROSS, point)
        _straight(point, DUDERSTADT)
    _straight(ROSS, north_point, 480)
    _straight(north_point, DUDERSTADT, 480)
    _straight(DUDERSTADT, south_point, 480)
    _straight(south_point, ROSS, 480)

    def ride(origin, dest, ride_id):
        return {
            "id": ride_id,
            "pickup_lat": origin[0],
            "pickup_lng": origin[1],
            "dest_lat": dest[0],
            "dest_lng": dest[1],
            "direct_minutes": 10,
            "spare_minutes": 20,
            "mood": "Calm",
            "talk": "Silence",
            "unsafe_phrase": 0,
        }

    north = ride(ROSS, DUDERSTADT, "ride_north")
    offered = offer_places(north)
    ids = [item["id"] for item in offered]
    assert "geddes-river" in ids, ids
    assert "gallup" not in ids, ids
    for item in offered:
        known = cached_via(ROSS, (item["point"]["lat"], item["point"]["lng"]), DUDERSTADT)
        assert known is None or known["doubled"] <= 150, (item["id"], None if known is None else known["doubled"])
    north_offer = next(item["point"] for item in offered if item["id"] == "huron-parkway")

    south = ride(DUDERSTADT, ROSS, "ride_south")
    south_offered = offer_places(south)
    south_offer = next(item["point"] for item in south_offered if item["id"] == "huron-parkway")
    assert (north_offer["lat"], north_offer["lng"]) != (south_offer["lat"], south_offer["lng"])

    def answer(ride_id):
        return {
            "rideId": ride_id,
            "answer": "options",
            "understood": {"spareMinutes": 20, "mood": "Calm", "talk": "Silence"},
            "options": [
                {"name": "Straight there", "via": [], "pitch": "Straight to the door."},
                {"name": "The bridge", "via": ["huron-parkway"], "pitch": "Over the river."},
            ],
            "recommend": "The bridge",
            "reason": "The bridge is the one.",
            "checked": [],
            "remembered": "",
            "urgent": False,
        }

    _straight(ROSS, DUDERSTADT, 600)
    _straight(DUDERSTADT, ROSS, 600)
    north["places_json"] = json.dumps(offered)
    kind, body = decide(north, answer("ride_north"))
    assert kind == "options", (kind, body)
    assert any(item["name"] == "The bridge" for item in body["options"]), body
    south["places_json"] = json.dumps(south_offered)
    kind, body = decide(south, answer("ride_south"))
    assert kind == "options", (kind, body)
    assert any(item["name"] == "The bridge" for item in body["options"]), body


def repair_answers(customer, crew):
    """Grok's places are repaired before a refusal. Only an unreadable answer is sent back."""
    from places import place_by_id
    from plan import decide
    from routing import bad_place_ids, remember_leg

    gallup = place_by_id("gallup")
    huron = place_by_id("huron-parkway")
    gpts = [(item["lat"], item["lng"]) for item in gallup["vias"]]
    hpts = [(item["lat"], item["lng"]) for item in huron["vias"]]
    assert len(gpts) >= 2 and len(hpts) >= 2, (len(gpts), len(hpts))
    origin = (42.25001, -83.76001)
    dest = (42.26001, -83.70001)
    direct = "I can only offer the direct drive right now."

    def trip():
        return {
            "id": "ride_repair",
            "pickup_lat": origin[0],
            "pickup_lng": origin[1],
            "dest_lat": dest[0],
            "dest_lng": dest[1],
            "direct_minutes": 10,
            "spare_minutes": 20,
            "mood": "Calm",
            "talk": "Silence",
            "places_json": json.dumps([
                {"id": "gallup", "point": {"lat": gpts[0][0], "lng": gpts[0][1]}},
                {"id": "huron-parkway", "point": {"lat": hpts[0][0], "lng": hpts[0][1]}},
            ]),
        }

    def plan(options, recommend):
        return {
            "rideId": "ride_repair",
            "answer": "options",
            "understood": {"spareMinutes": 20, "mood": "Calm", "talk": "Silence"},
            "options": [{"name": "Straight there", "via": [], "pitch": "Straight to the door."}] + options,
            "recommend": recommend,
            "reason": "This is the one I would take.",
            "checked": [],
            "remembered": "",
            "urgent": False,
        }

    def turn(a, b):
        remember_leg(a, b, 400, 2000, [a, (a[0] + 0.004, a[1]), a, b])

    def straight(a, b, seconds=360):
        remember_leg(a, b, seconds, 2000, [a, b])

    straight(origin, dest, 600)
    turn(origin, gpts[0])
    turn(gpts[0], dest)
    straight(origin, gpts[1], 400)
    straight(gpts[1], dest, 400)
    kind, payload = decide(trip(), plan(
        [{"name": "The park", "via": ["gallup"], "pitch": "Grok wrote this pitch."}],
        "The park",
    ))
    assert kind == "options", (kind, payload)
    park = next(item for item in payload["options"] if item["name"] == "The park")
    assert park["pitch"] == "Grok wrote this pitch.", park["pitch"]
    assert park["via"] == ["gallup"] and abs(park["points"][0]["lat"] - gpts[1][0]) < 1e-6
    assert payload["recommend"] == "The park" and park["extraMinutes"] >= 2

    for point in gpts:
        turn(origin, point)
        turn(point, dest)
    kind, payload = decide(trip(), plan(
        [{"name": "The park", "via": ["gallup"], "pitch": "Grok wrote this pitch."}],
        "The park",
    ))
    assert kind == "options" and payload["reason"] == direct, (kind, payload)
    assert [item["name"] for item in payload["options"]] == ["Straight there"]
    assert "gallup" in bad_place_ids(origin, dest)

    for point in hpts:
        straight(origin, point, 400)
        straight(point, dest, 400)
    kind, payload = decide(trip(), plan(
        [{"name": "Both", "via": ["gallup", "huron-parkway"], "pitch": "Grok wrote both."}],
        "Both",
    ))
    both = next(item for item in payload["options"] if item["name"] == "Both")
    expect = huron["line"].strip()
    if not expect.endswith("."):
        expect += "."
    assert both["via"] == ["huron-parkway"] and both["pitch"] == expect, both
    assert payload["recommend"] == "Both"

    kind, payload = decide(trip(), plan(
        [
            {"name": "The park", "via": ["gallup"], "pitch": "Park pitch."},
            {"name": "The bridge", "via": ["huron-parkway"], "pitch": "Bridge pitch."},
        ],
        "The park",
    ))
    names = [item["name"] for item in payload["options"]]
    assert names == ["Straight there", "The bridge"], names
    assert payload["recommend"] == "The bridge"
    assert next(item["pitch"] for item in payload["options"] if item["name"] == "The bridge") == "Bridge pitch."

    short_o, short_d = (42.25111, -83.76111), (42.26111, -83.70111)
    straight(short_o, short_d, 600)
    straight(short_o, gpts[0], 300)
    straight(gpts[0], short_d, 300)
    brief = trip()
    brief["pickup_lat"], brief["pickup_lng"] = short_o
    brief["dest_lat"], brief["dest_lng"] = short_d
    kind, payload = decide(brief, plan(
        [{"name": "The park", "via": ["gallup"], "pitch": "Too short."}],
        "The park",
    ))
    assert kind == "options" and payload["reason"] == direct, payload
    assert [item["name"] for item in payload["options"]] == ["Straight there"]
    assert "gallup" not in bad_place_ids(short_o, short_d)

    assert decide(trip(), None)[0] == "refuse"
    assert decide(trip(), {"rideId": "ride_repair", "answer": "options"})[0] == "refuse"
    print("pass repair answer")


def new_flow(customer, crew):
    from places import DUDERSTADT, ROSS, scenic
    from pretend import PLAN_SECONDS, build_plan
    from routing import doubles_back, remember_leg, remember_table

    probe = subprocess.run(
        [sys.executable, "launch.py", "--bogus"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=15,
    )
    assert probe.stdout.strip() == "Unknown argument: --bogus", (probe.returncode, probe.stdout, probe.stderr)

    places = json.loads((ROOT / "places.json").read_text())["places"]
    assert len(places) >= 40, len(places)
    ids = {place["id"] for place in places}
    for need in ("gallup", "huron-parkway", "geddes-river"):
        assert need in ids, need
    from places import same_street
    from routing import hav as distance

    for place in places:
        road = place["vias"]
        assert 1 <= len(road) <= 3, (place["id"], len(road))
        assert place["lat"] == road[0]["lat"] and place["lng"] == road[0]["lng"], place["id"]
        assert place["via"]["lat"] == road[0]["lat"] and place["via"]["lng"] == road[0]["lng"], place["id"]
        for via in road:
            assert same_street(place["street"], via.get("name") or ""), (place["id"], place["street"], via.get("name"))
        for index, left in enumerate(road):
            for right in road[index + 1 :]:
                apart = distance((left["lat"], left["lng"]), (right["lat"], right["lng"]))
                assert apart > 8, (place["id"], round(apart))
    vias = [(place["via"]["lat"], place["via"]["lng"]) for place in places]
    for index, left in enumerate(vias):
        for right in vias[index + 1 :]:
            assert distance(left, right) >= 30, (places[index]["id"], round(distance(left, right)))
    for place in places:
        back = place["doubleBack"]
        assert any(
            isinstance(back.get(name), (int, float)) and back[name] <= 150
            for name in (
                "ross",
                "dude",
                "gallup",
                "stadium",
                "briarwood",
                "veterans",
                "nixon",
                "plymouth",
                "park",
            )
        ), place["id"]
    catalog = json.loads((ROOT / "route.json").read_text())["places"]
    gallup = next(item for item in catalog if item["id"] == "gallup")
    assert distance((gallup["lat"], gallup["lng"]), (42.2764, -83.6975)) <= 300
    straight = [(42.27, -83.74), (42.272, -83.74), (42.274, -83.74)]
    out = [(42.27, -83.74), (42.274, -83.74), (42.27, -83.74)]
    assert doubles_back(straight) == 0
    assert doubles_back(out) > 150
    for query, needle in (("EECS", "EECS"), ("Big House", "Big House")):
        status, body = call("GET", f"{customer}/api/places/search?q={query.replace(' ', '%20')}")
        assert status == 200 and any(needle in item["name"] for item in body["places"]), body
    status, body = call("GET", f"{customer}/api/places/search?q=not-a-real-place")
    assert status == 200 and isinstance(body["places"], list)
    status, body = call(
        "POST",
        f"{customer}/api/quote",
        {"pickup": {"lat": ROSS[0], "lng": ROSS[1]}, "destination": {"lat": 42.1, "lng": -83.7}},
    )
    assert body.get("error") == "We only drive in Ann Arbor.", (status, body)
    before = len(call("GET", f"{customer}/api/rides")[1]["rides"])
    status, body = call(
        "POST",
        f"{customer}/api/rides",
        {
            "pickup": {"lat": ROSS[0], "lng": ROSS[1]},
            "destination": {"lat": DUDERSTADT[0], "lng": DUDERSTADT[1]},
            "answers": {"mood": "Calm", "talk": "Silence", "note": "", "spareMinutes": 20},
            "riderKey": "cold-rider",
        },
    )
    assert body.get("error") == "The map service is not answering. Try again in a minute.", (status, body)
    assert len(call("GET", f"{customer}/api/rides")[1]["rides"]) == before
    _ride_points()
    status, cfg = call("GET", f"{customer}/api/config")
    assert status == 200 and cfg["practice"] is False and cfg["box"]["north"] == 42.325
    assert "googleMapsKey" in cfg and len(cfg["demoPickups"]) == 2
    assert PLAN_SECONDS == 12 and build_plan({"rideId": "ride_x", "mood": "", "places": []})["answer"] == "ask"

    ride_id = book(customer, note="MANUAL", spareMinutes=10, riderKey="spare-rider")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    point = _union_via()
    remember_leg(ROSS, point, 1200, 9000, [ROSS, point])
    try:
        bad = _options(intake, "The river road", ["union"])
        status, reply = post(intake["callbackUrl"], bad)
        assert status == 200, (status, reply)
        ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
        assert any(item["name"] == "The river road" for item in ride["options"]), ride["options"]
        assert ride["recommend"] == "The river road", ride["recommend"]
    finally:
        remember_leg(ROSS, point, 150, 1200, [ROSS, point])

    _clear_bad()
    ride_id = book(customer, note="MANUAL", spareMinutes=20, riderKey="turn-rider")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    remember_leg(ROSS, point, 400, 2000, [ROSS, (ROSS[0] + 0.004, ROSS[1]), ROSS, point])
    try:
        bad = _options(intake, "The river road", ["union"])
        status, reply = post(intake["callbackUrl"], bad)
        assert status == 200, (status, reply)
        ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
        assert [item["name"] for item in ride["options"]] == ["Straight there"], ride["options"]
        assert ride["reason"] == "I can only offer the direct drive right now.", ride["reason"]
    finally:
        remember_leg(ROSS, point, 150, 1200, [ROSS, point])

    ride_id = book(customer, note="MANUAL", spareMinutes=20, riderKey="via-rider")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    bad = _options(intake, "Nowhere", ["not-sent"])
    status, reply = post(intake["callbackUrl"], bad)
    assert status == 400 and "not-sent" in reply["error"], reply
    bad = answer(intake, "direct", False)
    bad["checked"] = [{"fact": "A guess.", "source": "https://example.com/weather"}]
    status, reply = post(intake["callbackUrl"], bad)
    assert status == 400 and "example.com" in reply["error"], reply

    ride_id = book(customer, note="MANUAL I don't feel safe", spareMinutes=30, riderKey="floor-rider")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    status, reply = post(intake["callbackUrl"], answer(intake, "direct", False))
    assert status == 400 and "urgent" in reply["error"], reply
    status, reply = post(intake["callbackUrl"], answer(intake, "direct", True))
    assert status == 200, (status, reply)

    ride_id = book(customer, mood="", note="MANUAL", spareMinutes=20, riderKey="ask-rider")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    status, reply = post(
        intake["callbackUrl"],
        {"rideId": ride_id, "answer": "ask", "question": "River or lights?", "replies": ["River", "Lights"]},
    )
    assert status == 200, (status, reply)
    assert call("GET", f"{customer}/api/rides/{ride_id}")[1]["status"] == "asking"
    status, reply = call("POST", f"{customer}/api/rides/{ride_id}/reply", {"text": "River"})
    assert status == 200, (status, reply)
    second = await_webhook(
        "/intake",
        lambda item, ride_id=ride_id: item.get("rideId") == ride_id and item.get("replied") == "River",
    )
    assert second.get("asked") == "River or lights?"
    status, reply = post(second["callbackUrl"], answer(second, "direct", False))
    assert status == 200, (status, reply)

    ride_id = book(customer, mood="", note="MANUAL", spareMinutes=20, riderKey="ask-twice")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    post(intake["callbackUrl"], {"rideId": ride_id, "answer": "ask", "question": "Which way?", "replies": []})
    call("POST", f"{customer}/api/rides/{ride_id}/reply", {"text": "Either"})
    second = await_webhook(
        "/intake",
        lambda item, ride_id=ride_id: item.get("rideId") == ride_id and item.get("replied") == "Either",
    )
    status, reply = post(
        second["callbackUrl"],
        {"rideId": ride_id, "answer": "ask", "question": "Again?", "replies": []},
    )
    assert status == 400 and "second" in reply["error"].lower(), reply

    ride_id = book(customer, note="MANUAL", spareMinutes=20, riderKey="note-rider")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    for index in range(8):
        status, reply = post(intake["noteUrl"], {"rideId": ride_id, "note": f"Looking at the light {index}."})
        assert status == 200, (index, status, reply)
    status, reply = post(intake["noteUrl"], {"rideId": ride_id, "note": "One note too many for this run."})
    assert status == 400 and "Eight" in reply["error"], reply
    assert len(call("GET", f"{customer}/api/rides/{ride_id}")[1]["notes"]) == 8

    far = (42.26000, -83.75000)
    maya = next(place for place in scenic() if place["id"] == "kerrytown")
    wait = (42.28421, -83.74588)
    remember_table([wait, far], [[0, 660], [660, 0]])
    from places import UNION

    remember_leg(far, UNION, 180, 2000, [far, UNION])
    ride_id = book_at(customer, far, note="MANUAL", spareMinutes=20, riderKey="away-rider")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    planned = answer(intake, "direct", False)
    assert post(intake["callbackUrl"], planned)[0] == 200
    assert choose_named(ride_id, planned["recommend"])[0] == 200
    dispatched = await_webhook("/dispatch", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    maya_row = next(item for item in dispatched["roster"] if item["name"] == "Maya")
    assert maya_row["minutesAway"] == 11, maya_row

    ride_id = book(customer, spareMinutes=20, talk="Silence", riderKey="ada")
    first = wait_for(f"{customer}/api/rides/{ride_id}", lambda item: item["status"] == "assigned")
    finish(crew, ride_id)
    ride_id = book(customer, note="MANUAL", spareMinutes=20, riderKey="ada")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id and item.get("riderKey") == "ada")
    assert intake["pastRides"] and intake["pastRides"][0]["option"] == first["chosen"], intake["pastRides"]
    assert "lat" not in json.dumps(intake)

    _clear_bad()
    ride_id = book(customer, note="MANUAL", spareMinutes=20, riderKey="cold-scenic")
    intake = await_webhook("/intake", lambda item, ride_id=ride_id: item.get("rideId") == ride_id)
    from places import UNION

    _forget_leg(ROSS, point)
    _forget_leg(point, UNION)
    try:
        planned = _options(intake, "The river road", ["union"])
        status, reply = post(intake["callbackUrl"], planned)
        assert status == 200, (status, reply)
        ride = call("GET", f"{customer}/api/rides/{ride_id}")[1]
        assert [item["name"] for item in ride["options"]] == ["Straight there"], ride["options"]
        assert ride["recommend"] == "Straight there"
    finally:
        remember_leg(ROSS, point, 150, 1200, [ROSS, point])
        remember_leg(point, UNION, 90, 400, [point, UNION])
    print("pass new flow")


def _clear_bad():
    from ledger import connect

    with connect() as conn:
        conn.execute("DELETE FROM route_cache WHERE key LIKE 'bad|%'")


def _forget_leg(a, b):
    from ledger import connect
    from routing import coord_key, round_pair

    a, b = round_pair(*a), round_pair(*b)
    key = f"route|{coord_key((a, b))}"
    with connect() as conn:
        conn.execute("DELETE FROM route_cache WHERE key = ?", (key,))


def book_at(customer, pickup, **fields):
    from places import popular

    dest = next(place for place in popular() if place["id"] == "union")
    payload = {
        "pickup": {"lat": pickup[0], "lng": pickup[1]},
        "destination": {"lat": dest["lat"], "lng": dest["lng"]},
        "answers": {
            "mood": fields.get("mood", "Calm"),
            "talk": fields.get("talk", "Silence"),
            "note": fields.get("note", ""),
            "spareMinutes": fields.get("spareMinutes", 20),
        },
        "riderKey": fields.get("riderKey", "rider-test"),
    }
    status, ride = call("POST", f"{customer}/api/rides", payload)
    if status != 201:
        raise AssertionError(f"book {status} {ride}")
    return ride["id"]


def tunnel_heals(customer, crew):
    """A stand-in replace: two failures run it once, a failure retries after the pause, success never does."""
    import crew as crew_mod
    from ledger import save_tunnel

    handle = tempfile.NamedTemporaryFile(prefix="heal-", suffix=".sqlite", delete=False)
    handle.close()
    saved_ledger = os.environ.get("LEDGER_PATH")
    saved_practice = os.environ.get("PRACTICE")
    os.environ["LEDGER_PATH"] = handle.name
    os.environ.pop("PRACTICE", None)
    try:
        init_ledger()
        calls = []

        def standin():
            calls.append("run")
            return "http://stand-in"

        def failing():
            calls.append("run")
            raise RuntimeError("down")

        def step(status, now, replace):
            crew_mod.note_probe(status, now)
            crew_mod.consider_heal(replace, now)

        def fresh():
            save_tunnel(1, 405, 0, 0)
            crew_mod.reset_heal()
            calls.clear()

        fresh()
        step(500, 0, standin)
        step(500, 1, standin)
        step(500, 2, standin)
        assert calls == ["run"], calls

        fresh()
        step(500, 0, failing)
        step(500, 1, failing)
        step(500, 2, failing)
        step(500, 31, failing)
        assert calls == ["run", "run"], calls

        fresh()
        step(405, 0, standin)
        step(405, 10, standin)
        step(405, 40, standin)
        assert calls == [], calls

        fresh()
        os.environ["PRACTICE"] = "1"
        step(500, 0, standin)
        step(500, 1, standin)
        assert calls == [], calls
        command = __import__("launch").tunnel_command()
        assert command[command.index("--protocol") + 1] == "http2", command
    finally:
        if saved_practice is None:
            os.environ.pop("PRACTICE", None)
        else:
            os.environ["PRACTICE"] = saved_practice
        if saved_ledger is None:
            os.environ.pop("LEDGER_PATH", None)
        else:
            os.environ["LEDGER_PATH"] = saved_ledger
        os.unlink(handle.name)
    print("pass tunnel heal")


def speech_lines(customer, crew):
    """Every sentence the page speaks for this ride is allowed, including the direct drive."""
    from serve import _shown_lines, _speech_parts

    ride = {
        "pickupName": "Ross School of Business",
        "directMinutes": 8,
        "reason": "I can only offer the direct drive right now.",
        "riderLine": "Maya is on the way.",
        "remembered": "Last time you liked the park.",
        "question": "Want the lit street?",
        "driverName": "Maya",
        "chosen": "The lit street",
        "price": 19,
        "options": [{"name": "The lit street", "pitch": "Grok wrote this pitch.", "line": "Along the lit street."}],
    }
    program = r"""
const fs = require("fs");
global.window = global;
const node = () => ({ style: {}, classList: { add() {}, remove() {} }, appendChild() {}, setAttribute() {}, append() {} });
global.document = { body: { classList: { contains() { return false; } }, appendChild() {} }, getElementById() { return null; }, createElement: node };
global.matchMedia = () => ({ matches: false });
window.matchMedia = global.matchMedia;
eval(fs.readFileSync(process.argv[1], "utf8"));
const script = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const ride = JSON.parse(process.argv[3]);
process.stdout.write(JSON.stringify(Desk.speechLines(script, ride)));
"""
    run = subprocess.run(
        [os.environ.get("NODE", "node"), "-e", program, str(ROOT / "ui.js"), str(ROOT / "bot" / "script.json"), json.dumps(ride)],
        cwd=ROOT, capture_output=True, text=True, timeout=20,
    )
    assert run.returncode == 0, run.stderr
    page = json.loads(run.stdout)
    row = {
        "pickup_name": ride["pickupName"],
        "direct_minutes": ride["directMinutes"],
        "options_json": json.dumps({"reason": ride["reason"], "options": ride["options"]}),
        "rider_line": ride["riderLine"],
        "remembered": ride["remembered"],
        "asked": ride["question"],
        "driver_name": ride["driverName"],
        "chosen_name": ride["chosen"],
        "route_choice": "scenic",
        "scenic_price": ride["price"],
        "direct_price": ride["price"],
    }
    script = json.loads((ROOT / "bot" / "script.json").read_text())
    allowed = set()
    for line in _shown_lines(script, row):
        allowed.update(_speech_parts(line))
    missing = []
    for line in page:
        for part in _speech_parts(line):
            if part not in allowed:
                missing.append(part)
    assert not missing, missing[:6]
    assert "Or straight there." in allowed and "8 minutes, no extra time." in allowed
    bare = dict(ride)
    bare["pickupName"] = ""
    bare_run = subprocess.run(
        [os.environ.get("NODE", "node"), "-e", program, str(ROOT / "ui.js"), str(ROOT / "bot" / "script.json"), json.dumps(bare)],
        cwd=ROOT, capture_output=True, text=True, timeout=20,
    )
    assert "Hi. Where to?" in json.loads(bare_run.stdout)
    print("pass speech lines")


def _door(place_id):
    from places import popular

    place = next(item for item in popular() if item["id"] == place_id)
    return (place["lat"], place["lng"])


def _pour_routes(dest):
    import sqlite3

    source = sqlite3.connect(f"file:{ROOT / 'data' / 'ledger.sqlite'}?mode=ro", uri=True)
    target = sqlite3.connect(dest)
    try:
        rows = source.execute("SELECT key, service, body, saved_at FROM route_cache").fetchall()
        target.executemany(
            "INSERT OR REPLACE INTO route_cache (key, service, body, saved_at) VALUES (?, ?, ?, ?)",
            rows,
        )
        target.commit()
    finally:
        source.close()
        target.close()


def shown_trips(customer, crew):
    """Practice answers for the shown trips include a scenic option of at least 3 extra minutes."""
    import launch
    from calls import grok_places, offer_places
    from places import DUDERSTADT, ROSS
    from plan import decide
    from pretend import build_plan
    from routing import route_leg

    folder = Path(tempfile.mkdtemp(prefix="shown-"))
    saved = os.environ.get("LEDGER_PATH")
    practice = os.environ.get("PRACTICE")
    os.environ["LEDGER_PATH"] = str(folder / "ledger.sqlite")
    os.environ["PRACTICE"] = "1"
    try:
        init_ledger()
        _pour_routes(folder / "ledger.sqlite")
        trips = (
            ("Ross to Duderstadt", ROSS, DUDERSTADT),
            ("Duderstadt to Ross", DUDERSTADT, ROSS),
            ("Ross to EECS", ROSS, _door("eecs")),
            ("Ross to Kerrytown", ROSS, _door("kerrytown")),
            ("Ross to Pierpont", ROSS, _door("pierpont")),
            ("Ross to Gallup", ROSS, _door("gallup")),
            ("Union to Stadium", _door("union"), _door("big-house")),
            ("Kerrytown to EECS", _door("kerrytown"), _door("eecs")),
        )
        from routing import check_places

        gallup = next(item for item in trips if item[0] == "Ross to Gallup")
        check_places(*gallup[1:])
        started = time.perf_counter()
        _first_answer(*gallup[1:])
        before = time.perf_counter() - started
        carried = launch.archive_ledger(folder)
        init_ledger()
        launch.restore_routes(carried)
        started = time.perf_counter()
        _first_answer(*gallup[1:])
        after = time.perf_counter() - started
        assert after < 4, (before, after)
        for name, origin, dest in trips:
            kind, payload = _first_answer(origin, dest)
            scenic = [item for item in payload["options"] if item.get("extraMinutes", 0) >= 3]
            assert kind == "options" and scenic, (name, kind, payload.get("options"))
    finally:
        if practice is None:
            os.environ.pop("PRACTICE", None)
        else:
            os.environ["PRACTICE"] = practice
        if saved is None:
            os.environ.pop("LEDGER_PATH", None)
        else:
            os.environ["LEDGER_PATH"] = saved
    print("pass shown trips")


def _first_answer(origin, dest):
    from calls import grok_places, offer_places
    from plan import decide
    from pretend import build_plan
    from routing import route_leg

    leg = route_leg(origin, dest)
    minutes = max(1, int(round(leg["seconds"] / 60))) if leg else 10
    ride = {
        "id": "ride_shown",
        "pickup_lat": origin[0],
        "pickup_lng": origin[1],
        "dest_lat": dest[0],
        "dest_lng": dest[1],
        "direct_minutes": minutes,
        "spare_minutes": 20,
    }
    offered = offer_places(ride)
    ride["places_json"] = json.dumps(offered)
    body = build_plan(
        {
            "rideId": ride["id"],
            "mood": "Calm",
            "talk": "Silence",
            "note": "",
            "spareMinutes": 20,
            "places": grok_places(offered),
        }
    )
    return decide(ride, body)


def fresh_routes(customer, crew):
    """--fresh keeps routes and clean and bad places, and leaves the rides behind."""
    import launch
    import sqlite3

    folder = Path(tempfile.mkdtemp(prefix="fresh-"))
    db = folder / "ledger.sqlite"
    conn = sqlite3.connect(db)
    conn.execute(
        "CREATE TABLE route_cache (key TEXT PRIMARY KEY, service TEXT NOT NULL, body TEXT NOT NULL, saved_at REAL NOT NULL)"
    )
    conn.execute("CREATE TABLE rides (id TEXT PRIMARY KEY)")
    conn.execute("INSERT INTO rides VALUES ('ride_old')")
    conn.execute("INSERT INTO route_cache VALUES ('route|kept', 'route', '{}', 1)")
    conn.execute("INSERT INTO route_cache VALUES ('clean|kept', 'clean', '[\"gallup\"]', 1)")
    conn.execute("INSERT INTO route_cache VALUES ('bad|kept', 'bad', '[\"union\"]', 1)")
    conn.commit()
    conn.close()
    carried = launch.archive_ledger(folder)
    assert not db.exists()
    saved = os.environ.get("LEDGER_PATH")
    os.environ["LEDGER_PATH"] = str(db)
    try:
        init_ledger()
        launch.restore_routes(carried)
        from ledger import connect

        with connect() as link:
            keys = {row["key"] for row in link.execute("SELECT key FROM route_cache")}
            rides = link.execute("SELECT COUNT(*) FROM rides").fetchone()[0]
        assert rides == 0, rides
        assert {"route|kept", "clean|kept", "bad|kept"} <= keys, keys
    finally:
        if saved is None:
            os.environ.pop("LEDGER_PATH", None)
        else:
            os.environ["LEDGER_PATH"] = saved
    print("pass fresh routes")


def quote(customer):
    from places import ROSS, popular

    union = next(place for place in popular() if place["id"] == "union")
    status, body = call(
        "POST",
        f"{customer}/api/quote",
        {"pickup": {"lat": ROSS[0], "lng": ROSS[1]}, "destination": {"lat": union["lat"], "lng": union["lng"]}},
    )
    assert status == 200, (status, body)
    assert body["price"] == fare(body["minutes"], 0)
    assert body["minutes"] == 2, body
    before = call("GET", f"{customer}/api/rides")[1]["rides"]
    call(
        "POST",
        f"{customer}/api/quote",
        {"pickup": {"lat": ROSS[0], "lng": ROSS[1]}, "destination": {"lat": union["lat"], "lng": union["lng"]}},
    )
    after = call("GET", f"{customer}/api/rides")[1]["rides"]
    assert len(after) == len(before)
    print("pass prices", status)


if __name__ == "__main__":
    main()
