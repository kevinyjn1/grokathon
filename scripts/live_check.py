#!/usr/bin/env python3
"""Book one ride through the real routines and print the timeline.

Exits non-zero if a step times out. Does not print secrets.
"""

import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from office import env  # noqa: E402


def lengths():
    found = {}
    for name in ("GROK_INTAKE_WEBHOOK_URL", "GROK_INTAKE_BEARER", "GROK_DISPATCH_WEBHOOK_URL", "GROK_DISPATCH_BEARER", "PUBLIC_BASE_URL"):
        found[name] = len(env(name))
    return found


def call(method, url, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            return response.status, json.loads(response.read())
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read())


def main():
    have = lengths()
    missing = [name for name, size in have.items() if size == 0]
    if missing or not env("PUBLIC_BASE_URL").startswith("https://"):
        print("live check needs both routines and an https PUBLIC_BASE_URL")
        for name, size in have.items():
            print(f"{name} length {size}")
        raise SystemExit(2)
    status, ride = call(
        "POST",
        "http://127.0.0.1:8642/api/rides",
        {"mood": "Calm", "destinationId": "union", "talk": "Silence", "note": "", "spareMinutes": 20},
    )
    if status != 201:
        print("book failed", status)
        raise SystemExit(1)
    deadline = time.time() + 120
    last = ride
    while time.time() < deadline:
        status, last = call("GET", f"http://127.0.0.1:8642/api/rides/{ride['id']}")
        print(f"{last['step']} {last['seconds']}s run {last.get('intakeRunId') or '-'} / {last.get('dispatchRunId') or '-'}")
        if last["status"] in {"assigned", "accepted", "started", "completed"}:
            for event in last["events"]:
                detail = event["detail"] or ""
                print(f"{event['seconds']:>4}s  {event['name']}  {detail}")
            return
        if last.get("timedOut"):
            print("timed out", last["step"], last.get("error") or "")
            raise SystemExit(1)
        time.sleep(2)
    print("timed out waiting")
    raise SystemExit(1)


if __name__ == "__main__":
    main()
