"""Driving routes from the public OSRM servers, cached in the ledger.

One request per second to each server. A failed call tries the second server
once. Legs are cached on their own so a via-point ride reuses them.
"""

import json
import math
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from office import env

PRIMARY = "https://router.project-osrm.org"
FALLBACK = "https://routing.openstreetmap.de/routed-car"
UA = "the-long-way/1.0"
TIMEOUT = 4
_LOCKS = {}
_NEXT = {}
_GATE = threading.Lock()


def offline():
    return env("ROUTING_OFFLINE") == "1"


def round_pair(lat, lng):
    return (round(float(lat), 5), round(float(lng), 5))


def coord_key(points):
    parts = []
    for lat, lng in points:
        lat, lng = round_pair(lat, lng)
        parts.append(f"{lng:.5f},{lat:.5f}")
    return ";".join(parts)


def hav(a, b):
    lat1, lng1 = map(math.radians, a)
    lat2, lng2 = map(math.radians, b)
    dlat, dlng = lat2 - lat1, lng2 - lng1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(min(1, h)))


def _pace(host):
    with _GATE:
        lock = _LOCKS.setdefault(host, threading.Lock())
    with lock:
        wait = _NEXT.get(host, 0) - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        _NEXT[host] = time.monotonic() + 1


def _fetch(base, path):
    host = urllib.parse.urlparse(base).netloc
    _pace(host)
    request = urllib.request.Request(base + path, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
        return json.load(response)


def _call(path):
    if offline():
        return None
    try:
        return _fetch(PRIMARY, path)
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        try:
            return _fetch(FALLBACK, path)
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
            return None


def cache_get(key):
    from ledger import connect

    with connect() as conn:
        row = conn.execute("SELECT body FROM route_cache WHERE key = ?", (key,)).fetchone()
    if not row:
        return None
    return json.loads(row["body"])


def cache_put(key, service, body):
    from ledger import connect

    with connect() as conn:
        conn.execute(
            """
            INSERT INTO route_cache (key, service, body, saved_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET body = excluded.body, saved_at = excluded.saved_at
            """,
            (key, service, json.dumps(body), time.time()),
        )


def _cached(service, key, path, read):
    hit = cache_get(f"{service}|{key}")
    if hit is not None:
        return hit
    data = _call(path)
    if data is None:
        return None
    body = read(data)
    if body is None:
        return None
    cache_put(f"{service}|{key}", service, body)
    return body


def densify(line, step=15):
    if len(line) < 2:
        return [(line[0][0], line[0][1], 0)] if line else []
    out = [(line[0][0], line[0][1], 0.0)]
    along = 0.0
    for nxt in line[1:]:
        dist = hav(line[0] if False else out[-1][:2], nxt)
        # walk from the previous raw point; use last emitted position
        start = out[-1][:2]
        dist = hav(start, nxt)
        if dist < 1:
            continue
        hops = max(1, int(dist // step))
        for i in range(1, hops + 1):
            frac = i / hops
            lat = start[0] + (nxt[0] - start[0]) * frac
            lng = start[1] + (nxt[1] - start[1]) * frac
            along += hav(out[-1][:2], (lat, lng))
            out.append((lat, lng, along))
    return out


def _heading(a, b):
    return math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))


def doubles_back(line):
    """How far the route drives back along a road it has just driven, in meters."""
    pts = densify(line)
    if len(pts) < 4:
        return 0
    worst = 0
    for i in range(len(pts) - 2):
        head = _heading(pts[i][:2], pts[i + 1][:2])
        for j in range(i + 2, len(pts) - 1):
            travelled = pts[j][2] - pts[i][2]
            if travelled < 40:
                continue
            if travelled > 800:
                break
            if hav(pts[i][:2], pts[j][:2]) > 28:
                continue
            back = _heading(pts[j][:2], pts[j + 1][:2])
            turn = abs((back - head + 180) % 360 - 180)
            if turn >= 120:
                worst = max(worst, travelled)
    return worst


def _line_from(data):
    if not data or data.get("code") != "Ok" or not data.get("routes"):
        return None
    route = data["routes"][0]
    raw = route.get("geometry", {}).get("coordinates") or []
    line = [(c[1], c[0]) for c in raw]
    if len(line) < 2:
        return None
    return {"seconds": route["duration"], "meters": route["distance"], "line": line}


def route_leg(a, b):
    a, b = round_pair(*a), round_pair(*b)
    key = coord_key((a, b))
    path = f"/route/v1/driving/{key}?overview=full&geometries=geojson"
    return _cached("route", key, path, _line_from)


def remember_leg(a, b, seconds, meters, line):
    a, b = round_pair(*a), round_pair(*b)
    cache_put(f"route|{coord_key((a, b))}", "route", {"seconds": seconds, "meters": meters, "line": line})


def join_lines(legs):
    line = []
    seconds = 0
    meters = 0
    for leg in legs:
        seconds += leg["seconds"]
        meters += leg["meters"]
        part = leg["line"]
        if line and part and hav(line[-1], part[0]) < 30:
            part = part[1:]
        line.extend(part)
    return line, seconds, meters


def route_via(origin, vias, dest):
    points = [round_pair(*origin)] + [round_pair(*p) for p in vias] + [round_pair(*dest)]
    legs = []
    for start, end in zip(points, points[1:]):
        leg = route_leg(start, end)
        if not leg:
            return None
        legs.append(leg)
    line, seconds, meters = join_lines(legs)
    minutes = max(1, int(round(seconds / 60))) if seconds else 0
    return {
        "minutes": minutes,
        "seconds": seconds,
        "kilometres": round(meters / 1000, 2),
        "line": line,
        "doubled": doubles_back(line),
    }


def _table_from(data):
    if not data or data.get("code") != "Ok":
        return None
    return data.get("durations")


def table(points):
    points = [round_pair(*p) for p in points]
    key = coord_key(points)
    path = f"/table/v1/driving/{key}?annotations=duration"
    return _cached("table", key, path, _table_from)


def remember_table(points, durations):
    points = [round_pair(*p) for p in points]
    cache_put(f"table|{coord_key(points)}", "table", durations)


# One table holds the pickup, the destination, and the road points.
# A second request covers the rest once that list passes 90 points.
TABLE_LIMIT = 90


def table_chunks(origin, dest, points):
    origin, dest = round_pair(*origin), round_pair(*dest)
    points = [round_pair(*point) for point in points]
    room = TABLE_LIMIT - 2
    if len(points) + 2 <= TABLE_LIMIT:
        groups = [points]
    else:
        groups = [points[index : index + room] for index in range(0, len(points), room)]
    chunks = []
    offset = 0
    for group in groups:
        chunks.append(([origin, dest, *group], offset))
        offset += len(group)
    return chunks


def via_times(origin, dest, points):
    """Seconds from origin through each point to dest. None where the table has no time."""
    totals = [None] * len(points)
    for chunk, offset in table_chunks(origin, dest, points):
        matrix = table(chunk)
        if not matrix:
            continue
        for index in range(len(chunk) - 2):
            if not matrix or index + 2 >= len(matrix) or not matrix[0] or index + 2 >= len(matrix[0]):
                continue
            there = matrix[0][index + 2]
            row = matrix[index + 2]
            onward = row[1] if row and len(row) > 1 else None
            if there is None or onward is None:
                continue
            totals[offset + index] = there + onward
    return totals


def _bad_key(origin, dest):
    return f"bad|{coord_key((origin, dest))}"


def bad_place_ids(origin, dest):
    """Places that made this pickup and destination turn the car around."""
    hit = cache_get(_bad_key(origin, dest))
    if not isinstance(hit, list):
        return set()
    return {item for item in hit if isinstance(item, str) and item}


def remember_bad_places(origin, dest, place_ids):
    ids = [item for item in place_ids if isinstance(item, str) and item]
    if not ids:
        return
    kept = bad_place_ids(origin, dest)
    kept.update(ids)
    cache_put(_bad_key(origin, dest), "bad", sorted(kept))


def cached_via(origin, via, dest):
    """Joined route when both legs are already cached. Does not call the router."""
    first = cache_get(f"route|{coord_key((origin, via))}")
    second = cache_get(f"route|{coord_key((via, dest))}")
    if not first or not second:
        return None
    line, seconds, meters = join_lines([first, second])
    return {"seconds": seconds, "meters": meters, "line": line, "doubled": doubles_back(line)}


def nearest(lat, lng):
    lat, lng = round_pair(lat, lng)
    key = f"{lng:.5f},{lat:.5f}"
    path = f"/nearest/v1/driving/{key}"

    def read(data):
        if not data or data.get("code") != "Ok":
            return None
        loc = data["waypoints"][0]["location"]
        return {"lat": loc[1], "lng": loc[0], "name": data["waypoints"][0].get("name") or ""}

    return _cached("nearest", key, path, read)


def minutes_between(a, b):
    leg = route_leg(a, b)
    if not leg:
        return None
    return max(1, int(round(leg["seconds"] / 60)))
