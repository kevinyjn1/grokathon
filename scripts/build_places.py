#!/usr/bin/env python3
"""Build places.json from named Ann Arbor spots.

Each place keeps up to three road points. They come from the measured point
and eight points 20 m around it, snapped onto the place's own street and kept
when they sit more than 8 m apart. One request per second, inside routing.py.
A place stays when at least one of nine trips passes it without doubling back
more than 150 m. The trip uses the road point with the shortest time.
"""

import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ledger import init  # noqa: E402
from places import DUDERSTADT, ROSS, UNION  # noqa: E402
from routing import hav, nearest, route_via, table  # noqa: E402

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
    ("geddes-river", "Geddes Avenue at the river", "road", 42.273539, -83.697812, 42.276362, -83.697507, "dark",
     "Geddes Avenue", "A wooded road down to the Huron by Gallup Park; the way north crosses the river on the Parkway bridge."),
    ("dicken-woods", "Dicken Woods Nature Area", "park", 42.265408, -83.779754, 42.26452, -83.77829, "dark",
     "South Maple Road", "A strip of oak woods and meadow beside South Maple Road."),
    ("dolph", "Dolph Nature Area", "park", 42.279028, -83.799323, 42.27906, -83.79728, "dark",
     "South Wagner Road", "The wooded edge of Dolph Park along Wagner Road; its lakes are mostly hidden."),
    ("veterans-park", "Veterans Memorial Park", "park", 42.282959, -83.780407, 42.28301, -83.77796, "dark",
     "North Maple Road", "Ball fields and lawns of a big city park beside Maple Road."),
    ("westgate", "Westgate", "downtown", 42.280695, -83.781203, 42.27951, -83.78197, "lit",
     "Jackson Avenue", "Lit storefronts of the Westgate shops along Jackson Avenue."),
    ("bird-hills", "Bird Hills Nature Area", "park", 42.303251, -83.766028, 42.30341, -83.76013, "dark",
     "Newport Road", "Steep wooded hills close on both sides of Newport Road."),
    ("bluffs", "Bluffs Nature Area", "park", 42.294310, -83.746884, 42.29453, -83.74920, "dark",
     "North Main Street", "A wooded bluff rising on the west side of North Main Street."),
    ("miller-woods", "Miller Nature Area", "park", 42.289711, -83.767731, 42.28837, -83.76863, "dark",
     "Miller Avenue", "A wooded hillside beside Miller Avenue on the way out of town."),
    ("river-drive-west", "West Huron River Drive", "road", 42.301432, -83.751788, 42.30009, -83.75094, "dark",
     "West Huron River Drive", "A winding river road; the Huron shows through the trees."),
    ("dhu-varren", "Dhu Varren Woods", "park", 42.316871, -83.720943, 42.31538, -83.72080, "dark",
     "Dhu Varren Road", "Old woods along Dhu Varren Road on the north edge of town."),
    ("ford-library", "the Ford Presidential Library", "campus", 42.288568, -83.713008, 42.28857, -83.71229, "lit",
     "Beal Avenue", "The low brick and glass presidential library and its lawn on Beal Avenue."),
    ("leslie-golf", "Leslie Park Golf Course", "park", 42.307116, -83.723195, 42.30745, -83.72517, "dark",
     "Traver Road", "Rolling fairways and woods along Traver Road."),
    ("plymouth-shops", "the Plymouth Road shops", "downtown", 42.302544, -83.706554, 42.30372, -83.70644, "lit",
     "Plymouth Road", "Lit shops and restaurants along Plymouth Road."),
    ("traverwood", "Traverwood Library", "campus", 42.308429, -83.713817, 42.307809, -83.714521, "lit",
     "Huron Parkway", "A modern library with big windows set in the woods by Huron Parkway."),
    ("arbor-hills", "Arbor Hills", "downtown", 42.257238, -83.698153, 42.25664, -83.69838, "lit",
     "Washtenaw Avenue", "Lit modern storefronts along Washtenaw Avenue."),
    ("arborland", "Arborland", "downtown", 42.255494, -83.688368, 42.25710, -83.68791, "lit",
     "Washtenaw Avenue", "A big lit shopping centre and its signs along Washtenaw Avenue."),
    ("cobblestone-farm", "Cobblestone Farm", "park", 42.244759, -83.710404, 42.24562, -83.71058, "dark",
     "Packard Road", "An 1844 cobblestone farmhouse and barn set back from Packard Road."),
    ("county-farm", "County Farm Park", "park", 42.255233, -83.700392, 42.25513, -83.70537, "dark",
     "Platt Road", "Open meadows and gardens of County Farm Park along Platt Road."),
    ("malletts-library", "Malletts Creek Library", "campus", 42.243974, -83.718029, 42.243165, -83.717982, "lit",
     "East Eisenhower Parkway", "A green-roofed library with lit windows on Eisenhower Parkway."),
    ("golf-outing", "the Golf and Outing Club", "park", 42.262244, -83.750218, 42.26228, -83.74765, "dark",
     "South Main Street", "Hilly fairways of a century-old golf club beside South Main Street."),
    ("briarwood", "Briarwood Mall", "downtown", 42.243596, -83.746943, 42.24037, -83.74669, "lit",
     "East Eisenhower Parkway", "The city's big lit mall, seen across its car park from Eisenhower Parkway."),
    ("yost", "Yost Ice Arena", "campus", 42.267587, -83.740541, 42.267571, -83.741635, "lit",
     "South State Street", "The 1923 brick field house of Yost Ice Arena on South State Street."),
    ("hands-on-museum", "the Hands-On Museum", "downtown", 42.281363, -83.746557, 42.282172, -83.746517, "lit",
     "East Huron Street", "An 1882 brick firehouse with its bell tower at Huron and Fifth."),
    ("hill-auditorium", "Hill Auditorium and Burton Tower", "campus", 42.278680, -83.737079, 42.27918, -83.73908, "lit",
     "North University Avenue", "West along North University to Burton Tower and Hill Auditorium."),
    ("law-quad", "the Law Quadrangle", "campus", 42.274954, -83.739263, 42.27379, -83.73924, "lit",
     "South University Avenue", "The stone walls and towers of the Law Quadrangle, floodlit at night."),
    ("south-university", "South University Avenue", "downtown", 42.275031, -83.733133, 42.27470, -83.73260, "lit",
     "South University Avenue", "A busy campus strip of lit cafes and shops."),
    ("state-theatre", "the State Theatre", "downtown", 42.279416, -83.740816, 42.279438, -83.739722, "lit",
     "South State Street", "The neon marquee of the 1942 State Theatre and the lit State Street shops."),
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
    pid, name, kind, lat, lng, look_lat, look_lng, dark, street, line = row
    return {
        "id": pid,
        "name": name,
        "kind": kind,
        "lat": lat,
        "lng": lng,
        "street": street,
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
BRIARWOOD = (42.2410, -83.7460)
VETERANS = (42.2800, -83.7790)
WASHTENAW_HP = (42.2560, -83.6900)
NIXON = (42.3040, -83.7090)
# Same cap as routing.table_chunks: pickup, destination, then road points.
TABLE_LIMIT = 90
_DIRS = {
    "north": "n",
    "south": "s",
    "east": "e",
    "west": "w",
    "n": "n",
    "s": "s",
    "e": "e",
    "w": "w",
}
_SUFFIX = {
    "street": "st",
    "st": "st",
    "avenue": "ave",
    "ave": "ave",
    "road": "rd",
    "rd": "rd",
    "drive": "dr",
    "dr": "dr",
    "boulevard": "blvd",
    "blvd": "blvd",
    "parkway": "pkwy",
    "pkwy": "pkwy",
    "lane": "ln",
    "ln": "ln",
    "court": "ct",
    "ct": "ct",
    "place": "pl",
    "pl": "pl",
    "heights": "hgts",
    "hgts": "hgts",
    "way": "way",
}


def gallup_point():
    for place in POPULAR:
        if place[0] == "gallup":
            return (place[4], place[5])
    return (42.277010, -83.696858)


def trip_list(gallup):
    return (
        ("ross", ROSS, DUDERSTADT),
        ("dude", DUDERSTADT, ROSS),
        ("gallup", UNION, gallup),
        ("stadium", KERRITOWN, STADIUM),
        ("briarwood", BRIARWOOD, KERRITOWN),
        ("veterans", VETERANS, WASHTENAW_HP),
        ("nixon", NIXON, STADIUM),
        ("plymouth", BRIARWOOD, NIXON),
        ("park", DUDERSTADT, VETERANS),
    )


def street_key(name):
    words = re.sub(r"[^a-z0-9]+", " ", (name or "").lower()).split()
    if not words:
        return ""
    if words[0] in _DIRS and len(words) > 1:
        words[0] = _DIRS[words[0]]
    if words[-1] in _SUFFIX and len(words) > 1:
        words[-1] = _SUFFIX[words[-1]]
    return " ".join(words)


def _without_direction(key):
    parts = key.split()
    if len(parts) > 1 and parts[0] in {"n", "s", "e", "w"}:
        return " ".join(parts[1:])
    return key


def same_street(wanted, got):
    left, right = street_key(wanted), street_key(got)
    if not left or not right:
        return False
    if left == right:
        return True
    return _without_direction(left) == right or _without_direction(right) == left


def compass(lat, lng, meters=20.0):
    north = meters / 111320.0
    east = meters / (111320.0 * math.cos(math.radians(lat)))
    steps = (
        (0.0, 0.0),
        (north, 0.0),
        (north, east),
        (0.0, east),
        (-north, east),
        (-north, 0.0),
        (-north, -east),
        (0.0, -east),
        (north, -east),
    )
    return [(lat + dlat, lng + dlng) for dlat, dlng in steps]


def road_vias(lat, lng, street):
    kept = []
    seen = []
    for point in compass(lat, lng):
        hit = nearest(*point)
        got = (hit or {}).get("name") or ""
        seen.append(got)
        if not hit or not same_street(street, got):
            continue
        snapped = {"lat": round(hit["lat"], 5), "lng": round(hit["lng"], 5), "name": hit["name"]}
        if any(hav((snapped["lat"], snapped["lng"]), (item["lat"], item["lng"])) <= 8 for item in kept):
            continue
        kept.append(snapped)
        if len(kept) == 3:
            break
    return kept, seen


def via_times(origin, dest, points):
    """Seconds through each point. Two tables when the list passes 90 points."""
    totals = [None] * len(points)
    room = TABLE_LIMIT - 2
    if len(points) + 2 <= TABLE_LIMIT:
        groups = [(0, points)]
    else:
        groups = [(index, points[index : index + room]) for index in range(0, len(points), room)]
    for offset, group in groups:
        matrix = table([origin, dest, *group])
        if not matrix:
            print(f"table miss {offset}", flush=True)
            continue
        for index in range(len(group)):
            if index + 2 >= len(matrix) or index + 2 >= len(matrix[0]):
                continue
            there = matrix[0][index + 2]
            row = matrix[index + 2]
            onward = row[1] if row and len(row) > 1 else None
            if there is None or onward is None:
                continue
            totals[offset + index] = there + onward
    return totals


def quickest(origin, dest, places):
    indexed = []
    for place in places:
        for via in place["vias"]:
            indexed.append((place, (via["lat"], via["lng"])))
    totals = via_times(origin, dest, [point for _, point in indexed])
    best = {}
    for (place, point), total in zip(indexed, totals):
        if total is None:
            best.setdefault(place["id"], None)
            continue
        current = best.get(place["id"])
        if current is None or total < current[0]:
            best[place["id"]] = (total, point)
    found = []
    for place in places:
        picked = best.get(place["id"])
        found.append((place, None if not picked else picked[1]))
    return found


def passes(scores):
    return any(value is not None and value <= 150 for value in scores.values())


def measure(places):
    ready = []
    for place in places:
        vias, seen = road_vias(place["lat"], place["lng"], place["street"])
        if not vias:
            names = ", ".join(repr(name) for name in seen)
            print(f"drop {place['id']}: no road point on {place['street']} ({names})", flush=True)
            continue
        place["vias"] = vias
        place["via"] = {"lat": vias[0]["lat"], "lng": vias[0]["lng"]}
        place["lat"], place["lng"] = place["via"]["lat"], place["via"]["lng"]
        shown = " ".join(f"{item['lat']:.5f},{item['lng']:.5f}" for item in vias)
        print(f"{place['id']} {len(vias)} {shown}", flush=True)
        ready.append(place)
    scores = {place["id"]: {} for place in ready}
    for name, origin, dest in trip_list(gallup_point()):
        print(f"trip {name}", flush=True)
        for place, point in quickest(origin, dest, ready):
            if point is None:
                scores[place["id"]][name] = None
                print(f"  {place['id']} miss", flush=True)
                continue
            routed = route_via(origin, [point], dest)
            value = None if not routed else routed["doubled"]
            scores[place["id"]][name] = value
            shown = "miss" if value is None else f"{value:.0f}"
            print(f"  {place['id']} {point[0]:.5f},{point[1]:.5f} {shown}", flush=True)
    kept = []
    names = [name for name, _, _ in trip_list(gallup_point())]
    for place in ready:
        back = scores[place["id"]]
        if not passes(back):
            print(f"drop {place['id']}: every test trip turns around", flush=True)
            continue
        place["doubleBack"] = {name: None if back.get(name) is None else round(back[name]) for name in names}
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
