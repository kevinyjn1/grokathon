"""Small HTTP helpers shared by the two apps."""

import json
import re
import urllib.parse
from http.server import BaseHTTPRequestHandler

from office import ROOT

TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".jpg": "image/jpeg",
    ".png": "image/png",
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
    "bot/script.json",
    "leaflet.css",
    "leaflet.js",
    "route.json",
    "photos/arboretum.jpg",
    "photos/gallup.jpg",
    "photos/bridge.jpg",
    "images/marker-icon.png",
    "images/marker-icon-2x.png",
    "images/marker-shadow.png",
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

    def cors(self):
        origin = self.headers.get("Origin", "")
        if origin.startswith("http://127.0.0.1:"):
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
