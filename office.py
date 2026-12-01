"""Shared desk: env, routes, the Grok call, and the contract."""

import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from pricing import fare

ROOT = Path(__file__).resolve().parent
CONTRACT = json.loads((ROOT / "contract.json").read_text())

# ride_b2c26133 on 30 Nov 2026: webhook send to intake callback was 14.9s.
MEASURED_GROK_SECONDS = 14.9
DEFAULT_WAIT_SECONDS = 45

BANNED = {
    "line",
    "coordinates",
    "lat",
    "lng",
    "latitude",
    "longitude",
    "geometry",
}
UNSAFE = ("i don't feel safe", "i dont feel safe")
PICKUP = "Ross"


def dotenv():
    path = ROOT / ".env"
    found = {}
    if not path.exists():
        return found
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        found[key.strip()] = value.strip().strip('"').strip("'")
    return found


def env(name):
    live = os.environ.get(name)
    if live is not None and live.strip():
        return live.strip()
    return dotenv().get(name, "").strip()


def wait_seconds():
    raw = env("WAIT_LIMIT_SECONDS")
    if raw:
        return float(raw)
    return float(DEFAULT_WAIT_SECONDS)


def load_routes():
    data = json.loads((ROOT / "route.json").read_text())
    catalog = {}
    for key, route in data.items():
        direct = int(route["directMinutes"])
        extra = int(route["extraMinutes"])
        catalog[key] = {
            "id": key,
            "label": route["label"],
            "stops": list(route["stops"]),
            "directMinutes": direct,
            "scenicMinutes": int(route["minutes"]),
            "scenicExtraMinutes": extra,
            "directPrice": fare(direct, 0),
            "scenicPrice": fare(direct, extra),
            "line": route["line"],
            "direct": route["direct"],
        }
    return catalog


def public_catalog():
    hidden = {"line", "direct"}
    return [
        {key: value for key, value in route.items() if key not in hidden}
        for route in load_routes().values()
    ]


def unsafe_phrase(*parts):
    text = " ".join(part or "" for part in parts).lower().replace("\u2019", "'")
    return any(phrase in text for phrase in UNSAFE)


def reject_coordinates(value):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in BANNED:
                raise RuntimeError(f"refusing to send {key} to Grok")
            reject_coordinates(item)
    elif isinstance(value, list):
        for item in value:
            reject_coordinates(item)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def post_webhook(url, token, payload):
    """One try, 8 seconds, no redirects. Returns status, run id, seconds."""
    import time

    reject_coordinates(payload)
    body = json.dumps(payload).encode()
    request = urllib.request.Request(url, data=body, method="POST")
    request.add_header("Content-Type", "application/json")
    request.add_header("Authorization", f"Bearer {token}")
    request.add_header("User-Agent", "the-long-way/1.0")
    opener = urllib.request.build_opener(NoRedirect)
    started = time.monotonic()
    try:
        with opener.open(request, timeout=8) as response:
            raw = response.read().decode()[:400]
            status = response.status
    except urllib.error.HTTPError as err:
        raw = err.read().decode()[:400]
        status = err.code
    seconds = time.monotonic() - started
    return status, run_id(raw), seconds


def run_id(raw):
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return None
    if not isinstance(data, dict):
        return None
    for key in ("runUuid", "runId", "run_id", "id"):
        value = data.get(key)
        if isinstance(value, str) and value:
            return value
    return None


def callback_url(kind, token):
    base = env("PUBLIC_BASE_URL").rstrip("/")
    return f"{base}/api/grok/{kind}/{token}" if base else ""


def check_fields(kind, body):
    spec = CONTRACT[kind]
    problems = []
    if not isinstance(body, dict):
        return ["Expected a JSON object."]
    for key, rule in spec.items():
        if key not in body:
            problems.append(f"Missing {key}.")
            continue
        problems.extend(check_value(key, body[key], rule))
    return problems


def check_value(key, value, rule):
    if rule == "string":
        if not isinstance(value, str) or not value.strip():
            return [f"{key} must be text."]
    elif rule == "string?":
        if value is not None and not isinstance(value, str):
            return [f"{key} must be text or null."]
    elif rule == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return [f"{key} must be a number."]
    elif rule == "boolean":
        if not isinstance(value, bool):
            return [f"{key} must be true or false."]
    elif rule == "array":
        if not isinstance(value, list):
            return [f"{key} must be a list."]
    elif rule.startswith("enum:") or "|" in rule and not rule.endswith("?"):
        choices = rule.split(":", 1)[-1].split("|")
        if value not in choices:
            return [f"{key} must be one of {', '.join(choices)}."]
    return []


def contract_names():
    names = []
    for spec in CONTRACT.values():
        names.extend(spec.keys())
    return names


def missing_in_text(text):
    return [name for name in contract_names() if name not in text]
