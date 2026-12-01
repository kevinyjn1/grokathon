#!/usr/bin/env python3
"""Customer app. Port 8642. Books a ride and follows it. Grok chooses the drive."""

from http.server import ThreadingHTTPServer

from calls import fire_intake_for, spawn
from ledger import claim_retry, create_ride, get_ride, init, list_rides, present, tonight_summary, tunnel_blocks, tunnel_view
from office import env, load_routes, public_catalog, unsafe_phrase
from serve import Desk

HOST = "127.0.0.1"


class Customer(Desk):
    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self):
        path = self.url_path()
        if path == "/api/health":
            port = env("CREW_PORT") or "8643"
            self.send_json(
                200,
                {"ok": True, "role": "customer", "crew": f"http://127.0.0.1:{port}", "tunnel": tunnel_view()},
            )
            return
        if path == "/api/tonight":
            self.send_json(200, tonight_summary())
            return
        if path == "/api/catalog":
            self.send_json(200, {"pickup": "Ross", "routes": public_catalog()})
            return
        if path == "/api/rides":
            self.send_json(200, {"rides": [present(ride) for ride in list_rides()]})
            return
        if path.startswith("/api/rides/"):
            ride = get_ride(path[len("/api/rides/") :])
            if not ride:
                self.send_json(404, {"error": "Ride not found"})
                return
            self.send_json(200, present(ride))
            return
        if path in {"", "/"}:
            self.serve_file("index.html")
            return
        if path == "/stage":
            self.serve_file("stage.html")
            return
        if path == "/kit":
            self.serve_file("kit.html")
            return
        self.serve_file(path.lstrip("/"))

    def do_POST(self):
        path = self.url_path()
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        if path == "/api/rides":
            self.send_json(*book(body))
            return
        if path.startswith("/api/rides/") and path.endswith("/retry"):
            ride_id = path[len("/api/rides/") : -len("/retry")]
            self.send_json(*retry(ride_id))
            return
        self.send_json(404, {"error": "Not found"})


def book(body):
    if tunnel_blocks():
        return 503, {"error": "The office is offline right now. Try again in a minute."}
    routes = load_routes()
    dest = body.get("destinationId")
    if dest not in routes:
        return 400, {"error": "Pick a drop-off from the list"}
    mood = body.get("mood")
    talk = body.get("talk")
    note = body.get("note") if isinstance(body.get("note"), str) else ""
    if not isinstance(mood, str) or not mood.strip():
        return 400, {"error": "Say how you feel"}
    if not isinstance(talk, str) or not talk.strip():
        return 400, {"error": "Say whether you want to talk"}
    mood_full = mood.strip()
    talk_full = talk.strip()
    note_full = note.strip()
    try:
        spare = int(body.get("spareMinutes"))
    except (TypeError, ValueError):
        return 400, {"error": "Spare minutes should be a number"}
    if spare < 0 or spare > 180:
        return 400, {"error": "Spare minutes should be between 0 and 180"}
    route = routes[dest]
    ride = create_ride(
        {
            "mood": mood_full[:80],
            "destination_id": dest,
            "destination": route["label"],
            "talk": talk_full[:80],
            "note": note_full[:500],
            "unsafe": unsafe_phrase(mood_full, talk_full, note_full),
            "spare_minutes": spare,
            "direct_minutes": route["directMinutes"],
            "scenic_minutes": route["scenicMinutes"],
            "scenic_extra": route["scenicExtraMinutes"],
            "direct_price": route["directPrice"],
            "scenic_price": route["scenicPrice"],
        }
    )
    spawn(lambda ride_id: fire_intake_for(ride_id, route["stops"]), ride["id"])
    return 201, present(ride)


def retry(ride_id):
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    if ride["status"] != "booking":
        return 409, {"error": "Intake is still within the wait"}
    if tunnel_blocks():
        return 503, {"error": "The office is offline right now. Try again in a minute."}
    view = present(ride)
    if not view["canRetry"]:
        return 409, {"error": "Intake is still within the wait"}
    if not claim_retry(ride_id):
        saved = present(get_ride(ride_id))
        saved["canRetry"] = False
        return 200, saved
    routes = load_routes()
    route = routes[ride["destination_id"]]
    spawn(lambda rid: fire_intake_for(rid, route["stops"]), ride_id)
    return 200, present(get_ride(ride_id))


def main():
    init()
    port = int(env("CUSTOMER_PORT") or "8642")
    server = ThreadingHTTPServer((HOST, port), Customer)
    print(f"Customer app at http://{HOST}:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
