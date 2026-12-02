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


def speech_allowed(text, ride_id):
    """A clip is only for a sentence this ride shows, or a fixed line from the script."""
    try:
        script = json.loads((ROOT / "bot" / "script.json").read_text())
    except (OSError, json.JSONDecodeError):
        script = {}
    lines = []
    _script_strings(script, lines)
    for template in lines:
        if "{" not in template:
            if template == text:
                return True
            continue
        parts = SLOT.split(template)
        pattern = "^" + ".{0,80}".join(re.escape(part) for part in parts) + "$"
        if re.match(pattern, text):
            return True
    if not ride_id:
        return False
    from ledger import get_ride

    ride = get_ride(ride_id)
    if not ride:
        return False
    blob = " ".join(
        str(ride.get(key) or "")
        for key in ("rider_line", "remembered", "asked", "options_json", "replies_json", "chosen_name")
    )
    return text in blob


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
        if rel not in ALLOWED:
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
