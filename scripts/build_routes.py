#!/usr/bin/env python3
"""Build route.json from OpenStreetMap driving directions.

Pickup and drop-offs are Nominatim hits. Lines come from the public OSRM
server. Nothing here is a straight-line sketch.
"""

import json
import math
import urllib.request

UA = "the-long-way/1.0 (Ann Arbor campus ride demo)"

# lat, lng. Nominatim, 2026-11-30.
ROSS = (42.27274, -83.73754)  # Ross School of Business, 701 Tappan
ARB = (42.28052, -83.72841)  # Washington Heights, arb entrance
BRIDGE = (42.28230, -83.69780)  # Huron Parkway at the river, snapped later
FULLER = (42.28480, -83.71250)  # Fuller Road back toward North Campus
GALLUP = (42.27693, -83.70014)  # Gallup canoe livery, 3000 Fuller
KERRY = (42.28421, -83.74588)
ARGO = (42.29052, -83.74568)
STADIUM = (42.26583, -83.74783)
DOWNTOWN = (42.27930, -83.74830)  # Main at Liberty, snapped later

DEST = {
    "duderstadt": ((42.29118, -83.71577), "Duderstadt"),
    "eecs": ((42.29302, -83.71635), "EECS"),
    "pierpont": ((42.29112, -83.71760), "Pierpont"),
    "bursley": ((42.29380, -83.71989), "Bursley"),
    "baits": ((42.29196, -83.72335), "Baits"),
    "arb": ((42.27908, -83.72238), "The Arb"),
    "gallup": (GALLUP, "Gallup Park"),
    "union": ((42.27517, -83.74151), "Union"),
    "law": ((42.27367, -83.74036), "Law School"),
    "kerrytown": (KERRY, "Kerrytown"),
    "big-house": (STADIUM, "Big House"),
}

NORTH = ["duderstadt", "eecs", "pierpont", "bursley", "baits"]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=40) as resp:
        return json.load(resp)


def snap(point):
    lat, lng = point
    data = get(f"https://router.project-osrm.org/nearest/v1/driving/{lng},{lat}")
    loc = data["waypoints"][0]["location"]
    return (loc[1], loc[0])


def hav(a, b):
    lat1, lng1 = map(math.radians, a)
    lat2, lng2 = map(math.radians, b)
    dlat, dlng = lat2 - lat1, lng2 - lng1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def drive(points):
    loc = ";".join(f"{lng},{lat}" for lat, lng in points)
    url = (
        "https://router.project-osrm.org/route/v1/driving/"
        f"{loc}?overview=full&geometries=geojson"
    )
    data = get(url)
    if data.get("code") != "Ok":
        raise SystemExit(f"OSRM {data.get('code')} for {len(points)} points")
    route = data["routes"][0]
    raw = [(c[1], c[0]) for c in route["geometry"]["coordinates"]]
    return raw, route["duration"]


def thin(coords, min_m=40):
    kept = [coords[0]]
    for point in coords[1:]:
        if hav(kept[-1], point) >= min_m:
            kept.append(point)
    if kept[-1] != coords[-1]:
        kept.append(coords[-1])
    return [[round(lat, 5), round(lng, 5)] for lat, lng in kept]


def closest(line, point):
    return min(hav((lat, lng), point) for lat, lng in line)


def main():
    snapped = {
        "ross": snap(ROSS),
        "gate": snap(ARB),
        "bridge": snap(BRIDGE),
        "fuller": snap(FULLER),
        "gallup": snap(GALLUP),
        "kerry": snap(KERRY),
        "argo": snap(ARGO),
        "stadium": snap(STADIUM),
        "downtown": snap(DOWNTOWN),
    }
    for key, (point, _label) in DEST.items():
        snapped[key] = snap(point)

    scenic_vias = {}
    for key in NORTH:
        scenic_vias[key] = ["ross", "gate", "bridge", "fuller", key]
    scenic_vias["arb"] = ["ross", "gallup", "bridge", "arb"]
    scenic_vias["gallup"] = ["ross", "gate", "bridge", "gallup"]
    scenic_vias["union"] = ["ross", "kerry", "downtown", "union"]
    scenic_vias["law"] = ["ross", "gate", "kerry", "law"]
    scenic_vias["kerrytown"] = ["ross", "stadium", "argo", "kerrytown"]
    scenic_vias["big-house"] = ["ross", "kerry", "downtown", "big-house"]

    stops = {
        "duderstadt": ["Ross", "Nichols Arboretum", "Gallup Park", "Fuller Road", "Duderstadt"],
        "eecs": ["Ross", "Nichols Arboretum", "Gallup Park", "Fuller Road", "EECS"],
        "pierpont": ["Ross", "Nichols Arboretum", "Gallup Park", "Fuller Road", "Pierpont"],
        "bursley": ["Ross", "Nichols Arboretum", "Gallup Park", "Fuller Road", "Bursley"],
        "baits": ["Ross", "Nichols Arboretum", "Gallup Park", "Fuller Road", "Baits"],
        "arb": ["Ross", "Gallup Park", "Huron Parkway bridge", "The Arb"],
        "gallup": ["Ross", "Nichols Arboretum", "Huron Parkway bridge", "Gallup Park"],
        "union": ["Ross", "Kerrytown", "Main Street", "Union"],
        "law": ["Ross", "Nichols Arboretum", "Kerrytown", "Law School"],
        "kerrytown": ["Ross", "Big House", "Argo Dam", "Kerrytown"],
        "big-house": ["Ross", "Kerrytown", "Main Street", "Big House"],
    }

    out = {}
    problems = []
    for key, (_point, label) in DEST.items():
        scenic_pts = [snapped[name] for name in scenic_vias[key]]
        direct_pts = [snapped["ross"], snapped[key]]
        scenic, scenic_s = drive(scenic_pts)
        direct, direct_s = drive(direct_pts)
        minutes = max(1, round(scenic_s / 60))
        direct_minutes = max(1, round(direct_s / 60))
        extra = max(0, minutes - direct_minutes)
        line = thin(scenic)
        direct_line = thin(direct)
        if extra < 4:
            problems.append(f"{key} scenic only +{extra} min")
        if key in NORTH or key in {"gallup", "law"}:
            dist = closest(line, snapped["gate"])
            if dist > 80:
                problems.append(f"{key} misses the arb gate by {dist:.0f}m")
        if key in NORTH:
            for name, limit in (("bridge", 80), ("fuller", 80)):
                dist = closest(line, snapped[name])
                if dist > limit:
                    problems.append(f"{key} misses {name} by {dist:.0f}m")
        out[key] = {
            "label": label,
            "line": line,
            "direct": direct_line,
            "stops": stops[key],
            "minutes": minutes,
            "directMinutes": direct_minutes,
            "extraMinutes": extra,
        }
        print(f"{key:12} scenic {minutes:3}  direct {direct_minutes:3}  extra {extra:3}  pts {len(line)}")

    with open("route.json", "w") as fh:
        json.dump(out, fh, indent=2)
        fh.write("\n")
    if problems:
        print("PROBLEMS")
        for item in problems:
            print(" -", item)
        raise SystemExit(1)
    print("wrote route.json", len(out))


if __name__ == "__main__":
    main()
