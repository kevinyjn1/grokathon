"""Shared desk: env, routes, the Grok call, and the contract."""

import json
import math
import os
import re
import threading
import time
import unicodedata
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
UNSAFE = ("i don't feel safe", "i dont feel safe", "i do not feel safe")
APOSTROPHE = re.compile("['\u2018\u2019\u201b\u02bc`\u00b4\u2032]")
INVISIBLE = re.compile(r"[\u200b-\u200d\u2060\ufeff\u00ad]")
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


def wait_limits(status):
    """Plan waits 60 then 120. Dispatch waits 45 then 90. Tests set one dial for both."""
    raw = env("WAIT_LIMIT_SECONDS")
    if raw:
        slow = float(raw)
        return slow, slow * 2
    if status in {"planning", "asking", "booking"}:
        return 60.0, 120.0
    return 45.0, 90.0


def load_routes():
    from places import popular

    catalog = {}
    for place in popular():
        catalog[place["id"]] = {
            "id": place["id"],
            "label": place["name"],
            "stops": [],
            "lat": place["lat"],
            "lng": place["lng"],
            "detail": place.get("detail") or "",
        }
    return catalog


def public_catalog():
    return list(load_routes().values())


def normalize_words(text):
    text = unicodedata.normalize("NFKC", text or "")
    # NFKC splits the spacing acute (´) into a space plus a combining mark.
    text = text.replace(" \u0301", "'")
    text = INVISIBLE.sub("", text)
    text = APOSTROPHE.sub("'", text)
    text = text.lower()
    return re.sub(r"\s+", " ", text).strip()


def unsafe_phrase(*parts):
    text = normalize_words(" ".join(part or "" for part in parts))
    return any(phrase in text for phrase in UNSAFE)


def whole_minutes(value, low=0, high=240):
    """A whole number of minutes in range, or None."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if isinstance(value, float):
        if not math.isfinite(value) or value != math.trunc(value):
            return None
        value = int(value)
    if value < low or value > high:
        return None
    return value


def minute_problem(value):
    whole = whole_minutes(value)
    if whole is not None:
        return whole, None
    if (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        and value < 0
    ):
        return None, "pickupInMinutes is in the past. Send a whole number from 0 to 240."
    return None, "pickupInMinutes must be a whole number from 0 to 240."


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
    """One try. The whole call has 8 seconds. Redirects are refused."""
    reject_coordinates(payload)
    box = {}

    def once():
        try:
            box["result"] = post_once(url, token, payload)
        except Exception as exc:
            box["error"] = exc

    worker = threading.Thread(target=once, daemon=True)
    worker.start()
    worker.join(8)
    if worker.is_alive():
        raise TimeoutError("webhook exceeded 8 seconds")
    if "error" in box:
        raise box["error"]
    return box["result"]


VOICE_ID = re.compile(r"^[a-z0-9-]{1,64}$")
TTS_LANG = re.compile(r"^(auto|[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2})$")


def tts_request(body):
    """The spoken voice is chosen by the caller. This only checks the shape."""
    if not isinstance(body, dict):
        return None, (400, {"error": "Expected a JSON object"})
    text = body.get("text")
    if not isinstance(text, str):
        return None, (400, {"error": "TTS text must be 1–15,000 chars"})
    text = text.strip()
    if not text or len(text) > 15_000:
        return None, (400, {"error": "TTS text must be 1–15,000 chars"})
    voice = body.get("voice_id", "ara")
    if voice == "":
        voice = "ara"
    if not isinstance(voice, str) or VOICE_ID.fullmatch(voice) is None:
        return None, (400, {"error": "voice_id is invalid"})
    language = body.get("language", "en")
    if language == "":
        language = "en"
    if not isinstance(language, str) or TTS_LANG.fullmatch(language) is None:
        return None, (400, {"error": "language is invalid"})
    return (text, voice, language), None


def fetch_speech(text, voice_id, language):
    """MP3 bytes from xAI. The key stays in this process. None means it is not configured."""
    key = env("XAI_API_KEY")
    if not key:
        return None, "", b""
    payload = json.dumps({"text": text, "voice_id": voice_id, "language": language}).encode()
    request = urllib.request.Request("https://api.x.ai/v1/tts", data=payload, method="POST")
    request.add_header("Content-Type", "application/json")
    request.add_header("Authorization", f"Bearer {key}")
    request.add_header("User-Agent", "the-long-way/1.0")
    opener = urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(request, timeout=20) as response:
            kind = response.headers.get("Content-Type", "audio/mpeg")
            chunks = []
            total = 0
            while True:
                piece = response.read(65536)
                if not piece:
                    break
                total += len(piece)
                if total > 2_000_000:
                    return 502, "", b""
                chunks.append(piece)
            return response.status, kind, b"".join(chunks)
    except urllib.error.HTTPError as err:
        try:
            err.read(2048)
        except Exception:
            pass
        return err.code, "", b""
    except Exception:
        return 502, "", b""


def post_once(url, token, payload):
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
    return status, run_id(raw), time.monotonic() - started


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


def refusal(kind, ride_id, detail):
    """A 400 body that tells Grok what to send, plus one filled example per legal answer."""
    if kind == "dispatch":
        sentence = f'Send "answer": "assign" or "answer": "hold" ({detail})'
        expected = [
            {
                "rideId": ride_id,
                "answer": "assign",
                "driverName": "Maya",
                "pickupInMinutes": 4,
                "reason": "One line.",
                "riderLine": "Maya is on the way.",
                "driverBrief": "Meet the rider at the door. The ride is already chosen.",
            },
            {
                "rideId": ride_id,
                "answer": "hold",
                "reason": "One line.",
                "riderLine": "We're still finding a driver.",
            },
        ]
    else:
        sentence = f'Send "answer": "options" or "answer": "ask" ({detail})'
        expected = [
            {
                "rideId": ride_id,
                "answer": "options",
                "understood": {"spareMinutes": 20, "mood": "Calm", "talk": "Silence"},
                "options": [
                    {"name": "Straight there", "via": [], "pitch": "Straight to the door."},
                    {"name": "The long way", "via": ["gallup"], "pitch": "Out past the park."},
                ],
                "recommend": "The long way",
                "reason": "The park is the one I would take.",
                "checked": [
                    {"fact": "Dry tonight.", "source": "https://api.weather.gov/gridpoints/DTX/43,29/forecast/hourly"}
                ],
                "remembered": "",
                "urgent": False,
            },
            {
                "rideId": ride_id,
                "answer": "ask",
                "question": "Do you want the river or the lights?",
                "replies": ["The river", "The lights"],
            },
        ]
    return {"error": sentence, "expected": expected}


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
        if not isinstance(value, str) or (key != "note" and not value.strip()):
            return [f"{key} must be text."]
    elif rule == "text":
        if not isinstance(value, str):
            return [f"{key} must be text."]
    elif rule == "string?":
        if value is not None and not isinstance(value, str):
            return [f"{key} must be text or null."]
    elif rule == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return [f"{key} must be a number."]
    elif rule == "number?":
        if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float))):
            return [f"{key} must be a number or null."]
    elif rule == "boolean":
        if not isinstance(value, bool):
            return [f"{key} must be true or false."]
    elif rule == "array":
        if not isinstance(value, list):
            return [f"{key} must be a list."]
    elif rule == "object":
        if not isinstance(value, dict):
            return [f"{key} must be an object."]
    elif rule == "object?":
        if value is not None and not isinstance(value, dict):
            return [f"{key} must be an object or null."]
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


def missing_words(text, names):
    """A name counts only as its own word. directPrice does not cover price."""
    return [name for name in names if not re.search(rf"\b{re.escape(name)}\b", text)]


def missing_in_text(text):
    return missing_words(text, contract_names())
