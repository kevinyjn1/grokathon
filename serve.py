"""Small HTTP helpers shared by the two apps."""

import json
import re
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler

from office import ROOT, env, fetch_speech, tts_request

TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".mp4": "video/mp4",
    ".webmanifest": "application/manifest+json",
}
ALLOWED = {
    "index.html",
    "stage.html",
    "crew.html",
    "kit.html",
    "app.css",
    "app.js",
    "crew.js",
    "stage.js",
    "ui.js",
    "maps.js",
    "phone.html",
    "phone.js",
    "phone.css",
    "manifest.webmanifest",
    "apple-touch-icon.png",
    "favicon.png",
    "icon-192.png",
    "icon-512.png",
    "bot/script.json",
    "route.json",
    "photos/arboretum.jpg",
    "photos/gallup.jpg",
    "photos/bridge.jpg",
    "photos/main-lights.jpg",
    "photos/main-street.jpg",
    "photos/main-google.jpg",
    "photos/main-packard.jpg",
    "photos/kerry-fire.jpg",
    "photos/kerry-market.jpg",
    "photos/main-drive.mp4",
}
TOKEN = re.compile(r"(/api/grok/(?:intake|dispatch|note)/)[^\"\s]*")
SLOT = re.compile(r"\{[A-Za-z]+\}")


def _script_strings(value, found):
    if isinstance(value, str):
        found.append(value)
    elif isinstance(value, dict):
        for item in value.values():
            _script_strings(item, found)
    elif isinstance(value, list):
        for item in value:
            _script_strings(item, found)


def _clean_speech(raw):
    """The same cleaning the page uses before it speaks a sentence."""
    text = str(raw or "")
    text = re.sub(r"</?[^>]+>", " ", text)
    text = re.sub(r"\([^)]*\)", " ", text)
    text = re.sub(r"\$(\d+)\.(\d{2})", r"\1 dollars \2", text)
    text = re.sub(r"\$(\d+)", r"\1 dollars", text)
    text = re.sub(r"~", "about ", text)
    text = re.sub(r"\[[^\]]*\]", " ", text)
    text = re.sub(r"https?://\S+", " ", text, flags=re.I)
    text = re.sub(r"\b(?:ride|run)_[A-Za-z0-9-]+\b", " ", text)
    text = re.sub(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", " ", text, flags=re.I)
    text = re.sub(r"-?[0-9a-f]{2,}(?:-[0-9a-f]{2,})+-?", " ", text, flags=re.I)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _speech_parts(raw):
    text = _clean_speech(raw)
    if not text:
        return []
    bits = re.findall(r"[^.!?]+[.!?]+|[^.!?]+$", text)
    return [bit.strip() for bit in bits if bit.strip()]


def _minute_word(value):
    try:
        number = int(value)
    except (TypeError, ValueError):
        return ""
    return "1 minute" if number == 1 else f"{number} minutes"


def _shown_lines(script, ride):
    lines = []
    for key in (
        "looking", "booked", "slow", "silent", "another", "directOnly", "failed",
        "offline", "holdingFact", "mood", "talk", "lost", "outside", "samePlace",
        "whereBare", "cancelAsk",
    ):
        if script.get(key):
            lines.append(script[key])
    if not ride:
        return lines
    for key in ("rider_line", "remembered", "asked"):
        if ride.get(key):
            lines.append(str(ride[key]))
    try:
        stored = json.loads(ride.get("options_json") or "{}")
    except json.JSONDecodeError:
        stored = {}
    if isinstance(stored, dict):
        if stored.get("reason"):
            lines.append(stored["reason"])
        for option in stored.get("options") or []:
            if isinstance(option, dict) and option.get("pitch"):
                lines.append(option["pitch"])
            if isinstance(option, dict) and option.get("line"):
                lines.append(option["line"])
    pickup = (ride.get("pickup_name") or "").strip()
    if not pickup or pickup == "on this street":
        lines.append(script.get("whereBare") or "Hi. Where to?")
    elif re.match(r"^(near |at |on )", pickup, re.I):
        lines.append(f"Hi. You're {pickup}. Where to?")
    else:
        lines.append(f"Hi. You're at {pickup}. Where to?")
        lines.append(f"Hi. You're near {pickup}. Where to?")
    direct = _minute_word(ride.get("direct_minutes"))
    if direct:
        lines.append(f"Straight there is {direct}. How much time can you spare for a nicer drive?")
        straight = script.get("straight") or "Or straight there. {minutes}, no extra time."
        lines.append(straight.replace("{minutes}", direct))
    driver = ride.get("driver_name") or ""
    if driver:
        lines.append(f"{driver} is on the way.")
    chosen = ride.get("chosen_name") or ""
    if chosen:
        if chosen.lower() == "straight there":
            lines.append("You're going straight there.")
        else:
            spoken = chosen[:1].lower() + chosen[1:] if chosen.startswith("The ") else chosen
            lines.append(f"You're on {spoken}.")
    price = ride.get("scenic_price") if ride.get("route_choice") == "scenic" else ride.get("direct_price")
    if price is not None and price != "":
        lines.append(f"You've arrived. That was ${price}.")
    return lines


def speech_allowed(text, ride_id):
    """Exactly the sentences this ride shows, after the page's cleaning."""
    try:
        script = json.loads((ROOT / "bot" / "script.json").read_text())
    except (OSError, json.JSONDecodeError):
        script = {}
    ride = None
    if ride_id:
        from ledger import get_ride

        ride = get_ride(ride_id)
    allowed = set()
    for line in _shown_lines(script, ride):
        allowed.update(_speech_parts(line))
    return text in allowed


class Desk(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def handle_error(self):
        err = sys.exc_info()[1]
        if isinstance(err, (BrokenPipeError, ConnectionResetError)):
            return
        super().handle_error()

    def log_message(self, fmt, *args):
        line = TOKEN.sub(r"\1[token]", fmt % args)
        print(f"{self.address_string()} {line}", flush=True)

    def send_json(self, code, obj):
        raw = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.cors()
        self.end_headers()
        self.wfile.write(raw)

    def public_name(self):
        """The Tailscale name when Serve forwarded this request. Empty on 127.0.0.1."""
        proto = (self.headers.get("X-Forwarded-Proto") or "").split(",")[0].strip().lower()
        if proto != "https":
            return ""
        raw = self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or ""
        raw = raw.split(",")[0].strip().lower()
        if not raw or raw.startswith("["):
            return ""
        name = raw.split(":")[0]
        if name in {"", "127.0.0.1", "localhost"}:
            return ""
        return name

    def other_base(self, which):
        """Where the other app is, for the way this request arrived."""
        name = self.public_name()
        if name:
            if which == "crew":
                return f"https://{name}:8443"
            return f"https://{name}"
        if which == "crew":
            port = env("CREW_PORT") or "8643"
            return f"http://127.0.0.1:{port}"
        port = env("CUSTOMER_PORT") or "8642"
        return f"http://127.0.0.1:{port}"

    def cors(self):
        origin = self.headers.get("Origin", "")
        name = self.public_name()
        https = {f"https://{name}", f"https://{name}:8443"} if name else set()
        if origin.startswith("http://127.0.0.1:") or origin in https:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def read_json(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            return None, (400, {"error": "Content-Length must be a number."})
        if length < 0:
            return None, (400, {"error": "Content-Length must be zero or more."})
        if length > 100_000:
            return None, (413, {"error": "Body is too large"})
        raw = self.rfile.read(length) if length else b""
        if not raw:
            return None, (400, {"error": "Expected a JSON body"})
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            return None, (400, {"error": "Expected JSON"})
        if not isinstance(body, dict):
            return None, (400, {"error": "Expected a JSON object"})
        return body, None

    def serve_file(self, rel):
        rel = rel.lstrip("/")
        if rel not in ALLOWED or (rel == "kit.html" and env("PRACTICE") != "1"):
            self.send_json(404, {"error": "Not found"})
            return
        full = (ROOT / rel).resolve()
        if not full.is_relative_to(ROOT) or not full.is_file():
            self.send_json(404, {"error": "Not found"})
            return
        data = full.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(full.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.cors()
        self.end_headers()
        self.wfile.write(data)

    def url_path(self):
        return urllib.parse.urlparse(self.path).path

    def send_audio(self, data, content_type):
        kind = (content_type or "").split(";", 1)[0].strip().lower()
        if not kind.startswith("audio/"):
            kind = "audio/mpeg"
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.cors()
        self.end_headers()
        self.wfile.write(data)

    def handle_tts(self, body):
        """Proxy one clip. The browser sends text; the key never leaves this process."""
        parsed, problem = tts_request(body)
        if problem:
            self.send_json(*problem)
            return
        ride_id = body.get("rideId") if isinstance(body.get("rideId"), str) else ""
        if not speech_allowed(parsed[0], ride_id):
            self.send_json(403, {"error": "That sentence is not part of this ride."})
            return
        try:
            self.connection.settimeout(25)
        except OSError:
            pass
        status, content_type, audio = fetch_speech(*parsed)
        if status == 200 and audio:
            self.send_audio(audio, content_type)
            return
        if status is None:
            self.send_json(503, {"error": "Voice is not configured."})
            return
        if status == 404:
            self.send_json(404, {"error": "unknown voice"})
            return
        if status == 401:
            self.send_json(401, {"error": "Voice is not configured."})
            return
        code = status if isinstance(status, int) and 400 <= status <= 599 else 502
        self.send_json(code, {"error": f"TTS {code}"})
