"""Small HTTP helpers shared by the two apps."""

import json
import re
import urllib.parse
from http.server import BaseHTTPRequestHandler

from office import ROOT, env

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
    "bot/script.json",
    "route.json",
    "photos/arboretum.jpg",
    "photos/gallup.jpg",
    "photos/bridge.jpg",
}
TOKEN = re.compile(r"(/api/grok/(?:intake|dispatch|note)/)[^\"\s]*")


class Desk(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(10)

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
