#!/usr/bin/env python3
"""Build places.json from named Ann Arbor spots. Photon for names, OSRM for the via test.

Does not use Overpass. One request per second, inside routing.py.
Drops a place only when both test trips double back more than 150 m.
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
    ("gallup", "Gallup Park", "park", 42.28090, -83.71140, 42.27960, -83.71020, "dark",
     "Fuller Road", "The river and the lawns show through the trees along Fuller Road."),
    ("furstenberg", "Furstenberg Nature Area", "park", 42.27840, -83.70780, 42.27720, -83.70640, "dark",
     "Fuller Road", "A strip of woods and marsh between Fuller Road and the river."),
    ("huron-parkway", "the Huron Parkway bridge", "bridge", 42.28230, -83.69780, 42.28140, -83.69720, "dark",
     "Huron Parkway", "The river is under the bridge, with trees on both banks."),
    ("huron-hills", "Huron Hills Golf Course", "park", 42.27540, -83.69180, 42.27420, -83.69040, "dark",
     "Huron Parkway", "Fairways and a few trees along Huron Parkway."),
    ("geddes", "Geddes Avenue", "road", 42.27310, -83.71240, 42.27240, -83.71240, "dark",
     "Geddes Avenue", "A tree-lined street of houses, with the road falling toward the river."),
    ("arb", "Nichols Arboretum", "park", 42.28052, -83.72841, 42.27980, -83.72760, "dark",
     "Washington Heights", "Only the trees at the Washington Heights gate show from the road."),
    ("forest-hill", "Forest Hill Cemetery", "cemetery", 42.27620, -83.72060, 42.27540, -83.71980, "dark",
     "Geddes Avenue", "A stone gate and old trees along Geddes Avenue."),
    ("cedar-bend", "Cedar Bend Drive", "road", 42.28670, -83.73540, 42.28610, -83.73460, "dark",
     "Cedar Bend Drive", "A narrow wooded switchback above the river."),
    ("fuller", "Fuller Park", "park", 42.28540, -83.72920, 42.28470, -83.72840, "dark",
     "Fuller Road", "A playing field and trees on the river side of Fuller Road."),
    ("argo", "Argo Cascades", "park", 42.29110, -83.74860, 42.29040, -83.74780, "dark",
     "Long Shore Drive", "The pond along Long Shore Drive, with the cascades just out of the car."),
    ("bandemer", "Bandemer Park", "park", 42.29620, -83.74940, 42.29540, -83.74860, "dark",
     "Barton Drive", "A low park and the railroad, seen from Barton Drive."),
    ("broadway", "the Broadway bridge", "bridge", 42.28820, -83.74620, 42.28760, -83.74540, "lit",
     "Broadway Street", "The river crossing into the north side, with the depot roofs nearby."),
    ("gandy", "the Gandy Dancer depot", "downtown", 42.28510, -83.74340, 42.28510, -83.74260, "lit",
     "Depot Street", "The old stone depot and its canopy, from Depot Street."),
    ("kerrytown", "Kerrytown market", "market", 42.28500, -83.74690, 42.28500, -83.74620, "lit",
     "Detroit Street", "The market sheds and brick shops along Detroit Street."),
    ("main-street", "Main Street", "downtown", 42.28040, -83.74860, 42.28040, -83.74780, "lit",
     "Main Street", "Shopfronts and the clock, close to the curb."),
    ("michigan-theater", "the Michigan Theater marquee", "downtown", 42.27950, -83.74210, 42.27950, -83.74140, "lit",
     "East Liberty Street", "The lit marquee over the sidewalk on East Liberty."),
    ("old-west-side", "the Old West Side", "downtown", 42.27460, -83.75540, 42.27400, -83.75460, "lit",
     "West Liberty Street", "Porches and old houses along West Liberty."),
    ("west-park", "West Park", "park", 42.28290, -83.75620, 42.28220, -83.75540, "dark",
     "Chapin Street", "A dark lawn and a band shell, seen from Chapin Street."),
    ("washtenaw", "Washtenaw Avenue", "road", 42.27040, -83.72880, 42.26980, -83.72800, "lit",
     "Washtenaw Avenue", "Storefronts and street lights on the way east."),
    ("burns", "Burns Park", "park", 42.25960, -83.72680, 42.25890, -83.72600, "dark",
     "Wells Street", "A neighborhood park and houses, quiet after dark."),
    ("stadium", "Michigan Stadium", "campus", 42.26590, -83.74880, 42.26520, -83.74800, "lit",
     "Main Street", "The brick wall of the stadium along Main Street."),
    ("union", "the Michigan Union", "campus", 42.27517, -83.74151, 42.27517, -83.74080, "lit",
     "South State Street", "The stone front of the Union on State Street."),
    ("lurie", "Lurie Tower", "campus", 42.29190, -83.71640, 42.29140, -83.71560, "lit",
     "Bonisteel Boulevard", "The bell tower above the north campus lawn."),
]

POPULAR = [
    ("duderstadt", "Duderstadt", "the Dude", "The glass building on North Campus.", 42.29118, -83.71577),
    ("eecs", "EECS", "EECS", "The computer science building on North Campus.", 42.29302, -83.71635),
    ("pierpont", "Pierpont", "Pierpont", "The commons on North Campus.", 42.29112, -83.71760),
    ("bursley", "Bursley", "Bursley", "A residence hall on North Campus.", 42.29380, -83.71989),
    ("baits", "Baits", "Baits", "A residence hall on North Campus.", 42.29196, -83.72335),
    ("arb", "The Arb", "the Arb", "The Washington Heights gate. Only the trees show from the road.", 42.28052, -83.72841),
    ("gallup", "Gallup Park", "Gallup Park", "The lot entrance on Fuller Road.", 42.28090, -83.71140),
    ("union", "Union", "the Michigan Union", "The front door on State Street.", 42.27517, -83.74151),
    ("law", "Law School", "the Law School", "The law quad on State Street.", 42.27367, -83.74036),
    ("kerrytown", "Kerrytown", "Kerrytown", "The market at Detroit Street.", 42.28421, -83.74588),
    ("big-house", "Big House", "the Big House", "Michigan Stadium.", 42.26583, -83.74783),
]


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
        "photo": None,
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


def gallup_point():
    for place in POPULAR:
        if place[0] == "gallup":
            return (place[4], place[5])
    return (42.28090, -83.71140)


def trip(origin, via, dest):
    routed = route_via(origin, [via], dest)
    if not routed:
        return None
    return routed["doubled"]


def nudge(lat, lng, step):
    return [
        (lat, lng),
        (lat + step, lng),
        (lat - step, lng),
        (lat, lng + step),
        (lat, lng - step),
    ]


def measure(places):
    gallup = gallup_point()
    kept = []
    for place in places:
        via = (place["via"]["lat"], place["via"]["lng"])
        best = None
        for lat, lng in nudge(via[0], via[1], 0.0006):
            ross = trip(ROSS, (lat, lng), DUDERSTADT)
            union = trip(UNION, (lat, lng), gallup)
            if ross is None or union is None:
                print(f"{place['id']}: map miss")
                continue
            print(f"{place['id']} {lat:.5f},{lng:.5f} ross {ross:.0f} union {union:.0f}")
            if best is None or max(ross, union) < max(best[0], best[1]):
                best = (ross, union, lat, lng)
            if ross <= 150 and union <= 150:
                best = (ross, union, lat, lng)
                break
        if not best:
            print(f"drop {place['id']}: no route")
            continue
        ross, union, lat, lng = best
        if ross > 150 or union > 150:
            print(f"drop {place['id']}: a test trip turns around ({ross:.0f}, {union:.0f})")
            continue
        place["via"] = {"lat": round(lat, 5), "lng": round(lng, 5)}
        place["lat"], place["lng"] = place["via"]["lat"], place["via"]["lng"]
        place["doubleBack"] = {"ross": round(ross), "union": round(union)}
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
