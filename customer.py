#!/usr/bin/env python3
"""Customer app. Port 8642. Quotes a ride, then follows the plan the rider chose."""

import json
import time
import urllib.parse
from http.server import ThreadingHTTPServer

from calls import fire_dispatch, fire_intake_for, spawn
from ledger import claim_retry, create_ride, get_ride, init, list_drivers, list_rides, present, tonight_summary, tunnel_blocks, tunnel_view, update_ride
from office import env, public_catalog, unsafe_phrase
from places import MAP_DOWN, OUTSIDE, desk_config, in_box, near, place_by_id, search, snap_point
from pricing import fare
from routing import ensure_screen, route_leg, route_via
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
            self.send_json(
                200,
                {
                    "ok": True,
                    "role": "customer",
                    "crew": self.other_base("crew"),
                    "tunnel": tunnel_view(),
                    "practice": env("PRACTICE") == "1",
                },
            )
            return
        if path == "/api/config":
            self.send_json(200, desk_config())
            return
        if path == "/api/places/search":
            query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("q", [""])[0]
            self.send_json(200, {"places": search(query)})
            return
        if path == "/api/places/near":
            found = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            try:
                lat = float(found.get("lat", [""])[0])
                lng = float(found.get("lng", [""])[0])
            except ValueError:
                self.send_json(400, {"error": "lat and lng are required"})
                return
            self.send_json(200, {"name": near(lat, lng)})
            return
        if path == "/api/streetview":
            self.serve_streetview()
            return
        if path == "/api/tonight":
            self.send_json(200, tonight_summary())
            return
        if path == "/api/catalog":
            self.send_json(200, {"pickup": "Ross", "routes": public_catalog()})
            return
        if path == "/api/rides":
            query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            key = query.get("riderKey", [""])[0]
            own = [present(ride) for ride in list_rides() if key and (ride.get("rider_key") or "") == key]
            self.send_json(200, {"rides": own})
            return
        if path.startswith("/api/rides/"):
            ride = get_ride(path[len("/api/rides/") :])
            if not ride:
                self.send_json(404, {"error": "Ride not found"})
                return
            self.send_json(200, decorate(ride))
            return
        if path in {"", "/"}:
            self.serve_file("index.html")
            return
        if path == "/stage":
            self.serve_file("stage.html")
            return
        if path == "/phone":
            self.serve_file("phone.html")
            return
        if path == "/kit":
            if env("PRACTICE") != "1":
                self.send_json(404, {"error": "Not found"})
                return
            self.serve_file("kit.html")
            return
        self.serve_file(path.lstrip("/"))

    def serve_streetview(self):
        """A street picture for a scenic stop. The map key stays on this process."""
        import urllib.request
        query = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        try:
            lat = float(query.get("lat", [""])[0])
            lng = float(query.get("lng", [""])[0])
        except ValueError:
            self.send_json(400, {"error": "lat and lng are required"})
            return
        if not (42.225 <= lat <= 42.325 and -83.8 <= lng <= -83.665):
            self.send_json(400, {"error": "Outside the map"})
            return
        try:
            heading = int(float(query.get("heading", ["0"])[0])) % 360
        except ValueError:
            heading = 0
        key = env("GOOGLE_MAPS_KEY")
        if not key:
            self.send_json(404, {"error": "No picture"})
            return
        url = "https://maps.googleapis.com/maps/api/streetview?" + urllib.parse.urlencode({
            "size": "800x500",
            "location": f"{lat:.5f},{lng:.5f}",
            "heading": str(heading),
            "pitch": "8",
            "fov": "70",
            "source": "outdoor",
            "key": key,
        })
        try:
            with urllib.request.urlopen(url, timeout=8) as res:
                data = res.read()
                kind = (res.headers.get("Content-Type") or "image/jpeg").split(";", 1)[0].strip().lower()
        except OSError:
            self.send_json(502, {"error": "No picture"})
            return
        if not data or not kind.startswith("image/"):
            self.send_json(502, {"error": "No picture"})
            return
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=86400")
        self.cors()
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        path = self.url_path()
        body, problem = self.read_json()
        if problem:
            self.send_json(*problem)
            return
        if path == "/api/tts":
            self.handle_tts(body)
            return
        if path == "/api/quote":
            self.send_json(*quote(body))
            return
        if path == "/api/rides":
            self.send_json(*book(body))
            return
        if path.startswith("/api/rides/") and path.endswith("/retry"):
            ride_id = path[len("/api/rides/") : -len("/retry")]
            self.send_json(*retry(ride_id))
            return
        if path.startswith("/api/rides/") and path.endswith("/reply"):
            ride_id = path[len("/api/rides/") : -len("/reply")]
            self.send_json(*reply(ride_id, body))
            return
        if path.startswith("/api/rides/") and path.endswith("/choose"):
            ride_id = path[len("/api/rides/") : -len("/choose")]
            self.send_json(*choose(ride_id, body))
            return
        if path == "/api/demo/reset":
            self.send_json(*reset_demo())
            return
        if path.startswith("/api/rides/") and path.endswith("/cancel"):
            ride_id = path[len("/api/rides/") : -len("/cancel")]
            self.send_json(*cancel_ride(ride_id))
            return
        self.send_json(404, {"error": "Not found"})


def _point(raw):
    if not isinstance(raw, dict):
        return None
    try:
        return float(raw.get("lat")), float(raw.get("lng"))
    except (TypeError, ValueError):
        return None


def _named(raw, snapped):
    given = raw.get("name") if isinstance(raw, dict) else ""
    if isinstance(given, str) and given.strip():
        snapped = dict(snapped)
        snapped["name"] = given.strip()
    return snapped


def quote(body):
    pickup = _point(body.get("pickup"))
    dest = _point(body.get("destination"))
    if not pickup or not dest or not in_box(*pickup) or not in_box(*dest):
        return 400, {"error": OUTSIDE}
    start = _named(body.get("pickup"), snap_point(*pickup))
    end = _named(body.get("destination"), snap_point(*dest))
    leg = route_leg((start["lat"], start["lng"]), (end["lat"], end["lng"]))
    if not leg:
        return 503, {"error": MAP_DOWN}
    minutes = max(1, int(round(leg["seconds"] / 60)))
    ensure_screen((start["lat"], start["lng"]), (end["lat"], end["lng"]))
    return 200, {
        "pickup": start,
        "destination": end,
        "minutes": minutes,
        "kilometres": round(leg["meters"] / 1000, 2),
        "price": fare(minutes, 0),
        "line": f"About {minutes} minutes, straight there.",
        "path": [{"lat": lat, "lng": lng} for lat, lng in leg["line"]],
    }


def book(body):
    if tunnel_blocks():
        return 503, {"error": "The office is offline right now. Try again in a minute."}
    pickup = _point(body.get("pickup"))
    dest = _point(body.get("destination"))
    if not pickup or not dest or not in_box(*pickup) or not in_box(*dest):
        return 400, {"error": OUTSIDE}
    answers = body.get("answers") if isinstance(body.get("answers"), dict) else {}
    said = body.get("said") if isinstance(body.get("said"), dict) else {}
    mood = answers.get("mood") if isinstance(answers.get("mood"), str) else ""
    talk = answers.get("talk") if isinstance(answers.get("talk"), str) else ""
    note = answers.get("note") if isinstance(answers.get("note"), str) else ""
    try:
        spare = int(answers.get("spareMinutes") if answers.get("spareMinutes") is not None else 0)
    except (TypeError, ValueError):
        return 400, {"error": "Spare minutes should be a number"}
    if spare < 0 or spare > 120:
        return 400, {"error": "Spare minutes should be between 0 and 120"}
    start = _named(body.get("pickup"), snap_point(*pickup))
    end = _named(body.get("destination"), snap_point(*dest))
    leg = route_leg((start["lat"], start["lng"]), (end["lat"], end["lng"]))
    if not leg:
        return 503, {"error": MAP_DOWN}
    minutes = max(1, int(round(leg["seconds"] / 60)))
    words = [mood, talk, note] + [value for value in said.values() if isinstance(value, str)]
    ride = create_ride(
        {
            "mood": mood.strip()[:80],
            "destination_id": "pin",
            "destination": end["name"],
            "talk": talk.strip()[:80],
            "note": note.strip()[:500],
            "unsafe": unsafe_phrase(*words),
            "spare_minutes": spare,
            "direct_minutes": minutes,
            "scenic_minutes": minutes,
            "scenic_extra": 0,
            "direct_price": fare(minutes, 0),
            "scenic_price": fare(minutes, 0),
            "pickup_lat": start["lat"],
            "pickup_lng": start["lng"],
            "dest_lat": end["lat"],
            "dest_lng": end["lng"],
            "pickup_name": start["name"],
            "rider_key": body.get("riderKey") if isinstance(body.get("riderKey"), str) else "",
            "rider_name": body.get("riderName") if isinstance(body.get("riderName"), str) else "",
            "said_json": json.dumps({key: said[key] for key in ("time", "mood", "talk") if isinstance(said.get(key), str)}),
        }
    )
    spawn(fire_intake_for, ride["id"])
    return 201, present(ride)


def choose(ride_id, body):
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    if ride["status"] != "choosing":
        return 409, {"error": "This ride is not choosing."}
    name = body.get("name")
    try:
        stored = json.loads(ride.get("options_json") or "{}")
    except json.JSONDecodeError:
        stored = {}
    option = next((item for item in stored.get("options") or [] if item.get("name") == name), None)
    if not option:
        names = ", ".join(item.get("name") or "" for item in stored.get("options") or [])
        return 400, {"error": f"Choose one of: {names}."}
    choice = "direct" if not option.get("via") else "scenic"
    update_ride(
        ride_id,
        status="boarded",
        chosen_name=option["name"],
        route_choice=choice,
        price=option["price"],
        scenic_minutes=option["minutes"],
        scenic_extra=option["extraMinutes"],
        scenic_price=option["price"],
        boarded_at=time.time(),
    )
    spawn(fire_dispatch, ride_id)
    return 200, present(get_ride(ride_id))


def reply(ride_id, body):
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    if ride["status"] != "asking":
        return 409, {"error": "This ride is not asking."}
    text = body.get("text") if isinstance(body.get("text"), str) else body.get("reply")
    if not isinstance(text, str) or not text.strip():
        return 400, {"error": "Send the rider's words."}
    update_ride(ride_id, status="planning", replied=text.strip()[:500])
    spawn(fire_intake_for, ride_id)
    return 200, present(get_ride(ride_id))


def reset_demo():
    """Clear every live ride so the rider and the driver start the demo again."""
    live = {"planning", "asking", "choosing", "boarded", "dispatching", "holding", "assigned", "accepted", "started"}
    cleared = 0
    for ride in list_rides():
        if ride.get("status") not in live:
            continue
        update_ride(ride["id"], status="cancelled", rider_message="Reset", driver_name=None)
        cleared += 1
    return 200, {"ok": True, "cleared": cleared}


def cancel_ride(ride_id):
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    if ride["status"] in {"started", "completed", "cancelled"}:
        return 409, {"error": "This ride can no longer be cancelled."}
    update_ride(ride_id, status="cancelled", rider_message="Cancelled by the rider", driver_name=None)
    return 200, decorate(get_ride(ride_id))


def retry(ride_id):
    ride = get_ride(ride_id)
    if not ride:
        return 404, {"error": "Ride not found"}
    if ride["status"] not in {"planning", "booking"}:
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
    spawn(fire_intake_for, ride_id)
    return 200, present(get_ride(ride_id))


def _path(leg):
    if not leg:
        return []
    return [{"lat": lat, "lng": lng} for lat, lng in leg.get("line") or []]


def decorate(ride):
    """Coordinates for the rider's map. They never go to Grok."""
    body = present(ride)
    if ride.get("pickup_lat") is None or ride.get("dest_lat") is None:
        return body
    origin = (ride["pickup_lat"], ride["pickup_lng"])
    dest = (ride["dest_lat"], ride["dest_lng"])
    body["pickupPoint"] = {"lat": origin[0], "lng": origin[1], "name": ride.get("pickup_name") or ""}
    body["destinationPoint"] = {"lat": dest[0], "lng": dest[1], "name": ride.get("destination") or ""}
    direct = route_leg(origin, dest)
    body["directPath"] = _path(direct)
    from plan import _campus_trio, route_points

    minutes = int(ride.get("direct_minutes") or 0)
    if minutes and body.get("options"):
        body["options"] = _campus_trio(ride, body["options"], origin, dest, minutes)
    spots = []
    seen = set()

    for option in body.get("options") or []:
        vias = route_points(option)
        for place_id, point in zip(option.get("via") or [], vias):
            place = place_by_id(place_id)
            if not place or place_id in seen:
                continue
            seen.add(place_id)
            spots.append(
                {
                    "id": place["id"],
                    "name": place["name"],
                    "lat": point[0],
                    "lng": point[1],
                    "lookAt": place.get("lookAt"),
                    "photo": place.get("photo"),
                }
            )
        option["path"] = _path(route_via(origin, vias, dest)) if vias else body["directPath"]
        if "main-street" in (option.get("via") or []):
            body["recommend"] = option["name"]
    body["spots"] = spots
    name = ride.get("driver_name")
    if name:
        driver = next((item for item in list_drivers() if item["name"] == name), None)
        away = 0
        if ride.get("pickup_at"):
            away = max(0, int(round((ride["pickup_at"] - time.time()) / 60)))
        body["driver"] = {
            "name": name,
            "waitingAt": driver.get("waitingAt") if driver else "",
            "minutesAway": away,
            "lat": driver.get("waitLat") if driver else None,
            "lng": driver.get("waitLng") if driver else None,
            "car": driver.get("car") if driver else "",
            "talk": driver.get("talk") if driver else "",
        }
        if driver and driver.get("waitLat") is not None:
            leg = route_leg((driver["waitLat"], driver["waitLng"]), origin)
            body["approachPath"] = _path(leg)
    return body


def main():
    init()
    port = int(env("CUSTOMER_PORT") or "8642")
    server = ThreadingHTTPServer((HOST, port), Customer)
    print(f"Customer app at http://{HOST}:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
