"""Scenic places, popular drop-offs, and the Ann Arbor box."""

import json
import urllib.error
import urllib.parse
import urllib.request

from office import ROOT, env
from routing import hav, nearest, round_pair

BOX = {"south": 42.225, "north": 42.325, "west": -83.800, "east": -83.665}
OUTSIDE = "We only drive in Ann Arbor."
MAP_DOWN = "The map service is not answering. Try again in a minute."
ROSS = (42.27274, -83.73754)
UNION = (42.27517, -83.74151)
DUDERSTADT = (42.29118, -83.71577)
TITLES = {
    "duderstadt": "the Duderstadt Center",
    "eecs": "EECS",
    "pierpont": "Pierpont Commons",
    "bursley": "Bursley Hall",
    "baits": "Baits",
    "arb": "the Arb",
    "gallup": "Gallup Park",
    "union": "the Michigan Union",
    "law": "the Law School",
    "kerrytown": "Kerrytown",
    "big-house": "the Big House",
}
NICKS = {
    "eecs": "eecs",
    "big house": "big-house",
    "the big house": "big-house",
    "the dude": "duderstadt",
    "dude": "duderstadt",
    "the arb": "arb",
    "arb": "arb",
    "the diag": "diag",
    "diag": "diag",
    "umma": "umma",
    "the union": "union",
    "union": "union",
}
EXTRAS = (
    {
        "id": "diag",
        "name": "the Diag",
        "spoken": "the Diag",
        "detail": "The lawn in the middle of central campus.",
        "lat": 42.27660,
        "lng": -83.73822,
    },
    {
        "id": "umma",
        "name": "UMMA",
        "spoken": "UMMA",
        "detail": "The art museum on State Street.",
        "lat": 42.27540,
        "lng": -83.73980,
    },
)
SOURCES = (
    "https://api.weather.gov/",
    "https://api.sunrise-sunset.org/",
    "https://www.a2gov.org/",
    "https://www.wcroads.org/",
    "https://mgoblue.com/",
    "https://api.water.noaa.gov/",
)


def in_box(lat, lng):
    try:
        lat, lng = float(lat), float(lng)
    except (TypeError, ValueError):
        return False
    return BOX["south"] <= lat <= BOX["north"] and BOX["west"] <= lng <= BOX["east"]


def _load(name):
    return json.loads((ROOT / name).read_text())


def scenic():
    data = _load("places.json")
    return data["places"] if isinstance(data, dict) else data


def popular():
    data = _load("route.json")
    if isinstance(data, dict) and "places" in data:
        return data["places"]
    if isinstance(data, dict):
        return list(data.values())
    return data


def sentence_name(place):
    if not place:
        return ""
    titled = TITLES.get(place.get("id") or "")
    if titled:
        return titled
    return place.get("name") or ""


def _card(place):
    return {
        "id": place["id"],
        "name": place.get("name") or "",
        "title": sentence_name(place),
        "spoken": place.get("spoken") or place.get("name") or "",
        "detail": place.get("detail") or place.get("line") or "",
        "lat": place["lat"],
        "lng": place["lng"],
    }


def _locals():
    found = []
    for place in list(popular()) + list(scenic()) + list(EXTRAS):
        found.append(place)
    return found


def _by_id(place_id):
    for place in _locals():
        if place.get("id") == place_id:
            return place
    return None


def search(query):
    text = (query or "").strip()
    found = []
    seen = set()

    def add(place):
        if not place or place.get("name") in seen or len(found) >= 5:
            return
        seen.add(place.get("name"))
        found.append(_card(place))

    nick = NICKS.get(text.lower())
    if nick:
        add(_by_id(nick))
    needle = text.lower()
    if needle:
        for place in _locals():
            names = " ".join(
                str(place.get(key) or "") for key in ("name", "spoken", "id")
            ).lower()
            if needle in names:
                add(place)
    if len(found) < 5:
        for place in photon(text):
            add(place)
            if len(found) >= 5:
                break
    return found[:5]


def photon(query):
    if not query or env("PHOTON_OFFLINE") == "1":
        return []
    box = f"{BOX['west']},{BOX['south']},{BOX['east']},{BOX['north']}"
    url = "https://photon.komoot.io/api?" + urllib.parse.urlencode(
        {"q": query, "limit": 5, "lat": 42.28, "lon": -83.74, "bbox": box}
    )
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "the-long-way/1.0"})
        with urllib.request.urlopen(request, timeout=2) as response:
            data = json.load(response)
    except (OSError, urllib.error.URLError, json.JSONDecodeError, TimeoutError):
        return []
    hits = []
    for feature in data.get("features") or []:
        coords = (feature.get("geometry") or {}).get("coordinates") or [None, None]
        lng, lat = coords[0], coords[1]
        if lat is None or not in_box(lat, lng):
            continue
        props = feature.get("properties") or {}
        name = props.get("name") or props.get("street") or "A place"
        city = props.get("city") or props.get("locality") or ""
        hits.append(
            {
                "id": None,
                "name": name,
                "detail": city or props.get("osm_value") or "In Ann Arbor",
                "lat": lat,
                "lng": lng,
            }
        )
    return hits


def near(lat, lng):
    best = None
    best_m = 250
    for place in list(popular()) + list(scenic()):
        dist = hav((lat, lng), (place["lat"], place["lng"]))
        if dist < best_m:
            best, best_m = place, dist
    if best:
        return f"near {sentence_name(best)}"
    street = _reverse_street(lat, lng)
    if street:
        return street
    return "a pinned place"


def _reverse_street(lat, lng):
    if env("PHOTON_OFFLINE") == "1":
        return None
    url = "https://photon.komoot.io/reverse?" + urllib.parse.urlencode({"lat": lat, "lon": lng})
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "the-long-way/1.0"})
        with urllib.request.urlopen(request, timeout=2) as response:
            data = json.load(response)
    except (OSError, urllib.error.URLError, json.JSONDecodeError, TimeoutError):
        return None
    features = data.get("features") or []
    if not features:
        return None
    props = features[0].get("properties") or {}
    street = props.get("street") or props.get("name")
    return f"on {street}" if street else None


def snap_point(lat, lng):
    hit = nearest(lat, lng)
    if not hit:
        lat, lng = round_pair(lat, lng)
        return {"lat": lat, "lng": lng, "name": near(lat, lng)}
    return {"lat": hit["lat"], "lng": hit["lng"], "name": near(hit["lat"], hit["lng"])}


def desk_config():
    practice = env("PRACTICE") == "1"
    return {
        "googleMapsKey": env("GOOGLE_MAPS_KEY"),
        "practice": practice,
        "box": BOX,
        "popular": [_card(place) for place in popular()],
        "demoPickups": [
            {"id": "ross", "name": "Ross", "lat": ROSS[0], "lng": ROSS[1]},
            {"id": "union", "name": "the Michigan Union", "lat": UNION[0], "lng": UNION[1]},
        ],
    }


def place_by_id(place_id):
    for place in scenic():
        if place["id"] == place_id:
            return place
    return None
