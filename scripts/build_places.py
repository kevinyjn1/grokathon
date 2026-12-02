#!/usr/bin/env python3
"""Build places.json from named Ann Arbor spots. Photon for names, OSRM for the via test.

Does not use Overpass. One request per second, inside routing.py.
Keeps a place when at least one of four trips passes it without doubling back more than 150 m.
"""

import json
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ledger import init  # noqa: E402
from places import DUDERSTADT, ROSS, UNION  # noqa: E402
from routing import doubles_back, route_via  # noqa: E402

# via sits mid-block on a named through street. lookAt is what the rider turns toward.
PLACES = [
    ("gallup", "Gallup Park", "park", 42.278484, -83.701879, 42.276362, -83.697507, "dark",
     "Fuller Road", "The river and the lawns show through the trees along Fuller Road."),
    ("furstenberg", "Furstenberg Nature Area", "park", 42.280863, -83.706506, 42.280020, -83.707326, "dark",
     "Fuller Road", "A strip of woods and marsh between Fuller Road and the river."),
    ("huron-parkway", "the Huron Parkway bridge", "bridge", 42.288094, -83.703791, 42.288094, -83.701800, "dark",
     "Huron Parkway", "The river is under the bridge, with trees on both banks."),
    ("huron-hills", "Huron Hills Golf Course", "park", 42.268689, -83.697911, 42.268698, -83.699429, "dark",
     "South Huron Parkway", "Fairways and a few trees along South Huron Parkway."),
    ("geddes", "Geddes Avenue", "road", 42.27310, -83.71240, 42.27240, -83.71240, "dark",
     "Geddes Avenue", "A tree-lined street of houses, with the road falling toward the river."),
    ("arb", "Nichols Arboretum", "park", 42.28052, -83.72841, 42.27980, -83.72760, "dark",
     "Washington Heights", "Only the trees at the Washington Heights gate show from the road."),
    ("forest-hill", "Forest Hill Cemetery", "cemetery", 42.27620, -83.72060, 42.27540, -83.71980, "dark",
     "Geddes Avenue", "A stone gate and old trees along Geddes Avenue."),
    ("cedar-bend", "Cedar Bend Drive", "road", 42.293146, -83.729044, 42.292200, -83.729000, "dark",
     "Cedar Bend Drive", "A narrow wooded switchback above the river."),
    ("fuller", "Fuller Park", "park", 42.287066, -83.728469, 42.288791, -83.728225, "dark",
     "Fuller Road", "A playing field and trees on the river side of Fuller Road."),
    ("argo", "Argo Cascades", "park", 42.291576, -83.742750, 42.290648, -83.742891, "dark",
     "Long Shore Drive", "The pond along Long Shore Drive, with the cascades just out of the car."),
    ("bandemer", "Bandemer Park", "park", 42.297391, -83.744604, 42.298450, -83.743257, "dark",
     "Lake Shore Drive", "A low park and the railroad, seen from Lake Shore Drive."),
    ("broadway", "the Broadway bridge", "bridge", 42.288547, -83.740445, 42.287900, -83.739300, "lit",
     "Broadway Street", "The river crossing into the north side, with the depot roofs nearby."),
    ("gandy", "the Gandy Dancer depot", "downtown", 42.287075, -83.741787, 42.287186, -83.741686, "lit",
     "Depot Street", "The old stone depot and its canopy, from Depot Street."),
    ("kerrytown", "Kerrytown market", "market", 42.283880, -83.746100, 42.283941, -83.746615, "lit",
     "Detroit Street", "The market sheds and brick shops along Detroit Street."),
    ("riverside", "Riverside Park", "park", 42.287649, -83.736571, 42.287609, -83.737128, "dark",
     "Canal Street", "A small park on the river, off Canal Street."),
    ("main-street", "Main Street", "downtown", 42.28040, -83.74860, 42.28040, -83.74780, "lit",
     "Main Street", "Shopfronts and the clock, close to the curb."),
    ("michigan-theater", "the Michigan Theater marquee", "downtown", 42.27950, -83.74210, 42.27950, -83.74140, "lit",
     "East Liberty Street", "The lit marquee over the sidewalk on East Liberty."),
    ("old-west-side", "the Old West Side", "downtown", 42.27460, -83.75540, 42.27400, -83.75460, "lit",
     "West Liberty Street", "Porches and old houses along West Liberty."),
    ("west-park", "West Park", "park", 42.285159, -83.756003, 42.283616, -83.755938, "dark",
     "Miller Avenue", "A dark lawn and a band shell, seen from Miller Avenue."),
    ("washtenaw", "Washtenaw Avenue", "road", 42.27040, -83.72880, 42.26980, -83.72800, "lit",
     "Washtenaw Avenue", "Storefronts and street lights on the way east."),
    ("burns", "Burns Park", "park", 42.266956, -83.730419, 42.267466, -83.730434, "dark",
     "Wells Street", "A neighborhood park and houses, quiet after dark."),
    ("stadium", "Michigan Stadium", "campus", 42.265867, -83.750268, 42.265828, -83.747827, "lit",
     "South Main Street", "The brick wall of the stadium along South Main Street."),
    ("union", "the Michigan Union", "campus", 42.275176, -83.740699, 42.275170, -83.741513, "lit",
     "South State Street", "The stone front of the Union on South State Street."),
    ("lurie", "Lurie Tower", "campus", 42.292163, -83.718655, 42.292028, -83.716181, "lit",
     "Murfin Avenue", "The bell tower above the north campus lawn."),
]

POPULAR = [
    ("duderstadt", "Duderstadt", "the Dude", "The glass building on North Campus.", 42.29118, -83.71577),
    ("eecs", "EECS", "EECS", "The computer science building on North Campus.", 42.29302, -83.71635),
    ("pierpont", "Pierpont", "Pierpont", "The commons on North Campus.", 42.29112, -83.71760),
    ("bursley", "Bursley", "Bursley", "A residence hall on North Campus.", 42.29380, -83.71989),
    ("baits", "Baits", "Baits", "A residence hall on North Campus.", 42.29196, -83.72335),
    ("arb", "The Arb", "the Arb", "The Washington Heights gate. Only the trees show from the road.", 42.28052, -83.72841),
    ("gallup", "Gallup Park", "Gallup Park", "The park road by the river.", 42.277010, -83.696858),
    ("union", "Union", "the Michigan Union", "The front door on State Street.", 42.27517, -83.74151),
    ("law", "Law School", "the Law School", "The law quad on State Street.", 42.27367, -83.74036),
    ("kerrytown", "Kerrytown", "Kerrytown", "The market at Detroit Street.", 42.28421, -83.74588),
    ("big-house", "Big House", "the Big House", "Michigan Stadium.", 42.26583, -83.74783),
]


PHOTOS = {
    "arb": "photos/arboretum.jpg",
    "gallup": "photos/gallup.jpg",
    "huron-parkway": "photos/bridge.jpg",
}


def record(row):
    pid, name, kind, lat, lng, look_lat, look_lng, dark, _street, line = row
    return {
        "id": pid,
        "name": name,
        "kind": kind,
        "lat": lat,
        "lng": lng,
        "via": {"lat": lat, "lng": lng},
        "lookAt": {"lat": look_lat, "lng": look_lng},
        "line": line,
        "afterDark": dark,
        "photo": PHOTOS.get(pid),
    }


def write_files(places):
    (ROOT / "places.json").write_text(json.dumps({"places": places}, indent=2) + "\n")
    popular = []
    for pid, name, spoken, detail, lat, lng in POPULAR:
        popular.append(
            {"id": pid, "name": name, "spoken": spoken, "detail": detail, "lat": lat, "lng": lng}
        )
    (ROOT / "route.json").write_text(json.dumps({"places": popular}, indent=2) + "\n")
    print(f"wrote {len(places)} scenic places and {len(popular)} popular places")


KERRITOWN = (42.28421, -83.74588)
STADIUM = (42.26583, -83.74783)
TRIP_NAMES = ("ross", "dude", "gallup", "stadium")


def gallup_point():
    for place in POPULAR:
        if place[0] == "gallup":
            return (place[4], place[5])
    return (42.277010, -83.696858)


def trip(origin, via, dest):
    routed = route_via(origin, [via], dest)
    if not routed:
        return None
    return routed["doubled"]


def nudge(lat, lng, step):
    return [
        (lat + step, lng),
        (lat - step, lng),
        (lat, lng + step),
        (lat, lng - step),
    ]


def four_trips(lat, lng, gallup):
    via = (lat, lng)
    scores = {
        "ross": trip(ROSS, via, DUDERSTADT),
        "dude": trip(DUDERSTADT, via, ROSS),
        "gallup": trip(UNION, via, gallup),
        "stadium": trip(KERRITOWN, via, STADIUM),
    }
    return scores


def passes(scores):
    return any(value is not None and value <= 150 for value in scores.values())


def measure(places):
    gallup = gallup_point()
    kept = []
    for place in places:
        via = (place["via"]["lat"], place["via"]["lng"])
        points = [(via[0], via[1])]
        for step in (0.0006, 0.0012, 0.0018):
            points.extend(nudge(via[0], via[1], step))
        chosen = None
        scores = None
        for index, (lat, lng) in enumerate(points):
            scores = four_trips(lat, lng, gallup)
            shown = " ".join(
                f"{name} {scores[name]:.0f}" if scores[name] is not None else f"{name} miss"
                for name in TRIP_NAMES
            )
            print(f"{place['id']} {lat:.5f},{lng:.5f} {shown}")
            if passes(scores):
                chosen = (lat, lng)
                break
            if index == 0:
                continue
        if chosen is None:
            print(f"drop {place['id']}: every test trip turns around")
            continue
        lat, lng = chosen
        place["via"] = {"lat": round(lat, 5), "lng": round(lng, 5)}
        place["lat"], place["lng"] = place["via"]["lat"], place["via"]["lng"]
        place["doubleBack"] = {
            name: None if scores[name] is None else round(scores[name]) for name in TRIP_NAMES
        }
        kept.append(place)
    return kept


def main():
    init()
    places = [record(row) for row in PLACES]
    if "--draft" in sys.argv:
        write_files(places)
        return
    places = measure(places)
    write_files(places)


if __name__ == "__main__":
    main()
