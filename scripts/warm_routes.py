#!/usr/bin/env python3
"""Warm the route through each place's road point for the usual trips.

A place more than 30 minutes off the direct drive is skipped. One request
per second, inside routing.py. A trip on the command line is warmed alone:

    python3 scripts/warm_routes.py 42.2727,-83.7375 42.2912,-83.7158
"""

import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ledger import init as init_ledger  # noqa: E402
from places import DUDERSTADT, ROSS, UNION, choose_via, popular, scenic  # noqa: E402
from routing import route_leg, route_via  # noqa: E402


def door(place_id):
    for place in popular():
        if place["id"] == place_id:
            return (place["lat"], place["lng"])
    raise SystemExit(f"missing popular place {place_id}")


def default_trips():
    return (
        ("Ross to Duderstadt", ROSS, DUDERSTADT),
        ("Duderstadt to Ross", DUDERSTADT, ROSS),
        ("Union to Stadium", UNION, door("big-house")),
        ("Ross to Gallup", ROSS, door("gallup")),
        ("Kerrytown to EECS", door("kerrytown"), door("eecs")),
        ("Ross to Kerrytown", ROSS, door("kerrytown")),
        ("Ross to Pierpont", ROSS, door("pierpont")),
    )


def parse_point(text):
    try:
        lat, lng = text.split(",")
        return (float(lat), float(lng))
    except ValueError:
        raise SystemExit("usage: python3 scripts/warm_routes.py [LAT,LNG LAT,LNG]") from None


def trips_from_argv(argv):
    if len(argv) == 1:
        return default_trips()
    if len(argv) == 3:
        origin, dest = parse_point(argv[1]), parse_point(argv[2])
        return (("command", origin, dest),)
    raise SystemExit("usage: python3 scripts/warm_routes.py [LAT,LNG LAT,LNG]")


def warm(origin, dest, spots):
    leg = route_leg(origin, dest)
    if not leg:
        print("  direct miss", flush=True)
        return 0, 1
    direct = max(1, int(round(leg["seconds"] / 60)))
    warmed = 0
    missed = 0
    for place, point, seconds in choose_via(origin, dest, spots):
        if point is None or seconds is None:
            continue
        detour = int(round(seconds / 60)) - direct
        if detour < 0:
            detour = 0
        if detour > 30:
            continue
        routed = route_via(origin, [point], dest)
        if routed:
            warmed += 1
            flag = "turn" if routed["doubled"] > 150 else "ok"
        else:
            missed += 1
            flag = "miss"
        print(f"  {place['id']} +{detour} min {point[0]:.5f},{point[1]:.5f} {flag}", flush=True)
    return warmed, missed


def main():
    started = time.perf_counter()
    init_ledger()
    jobs = trips_from_argv(sys.argv)
    spots = scenic()
    warmed = 0
    missed = 0
    for name, origin, dest in jobs:
        print(
            f"trip {name} {origin[0]:.5f},{origin[1]:.5f} -> {dest[0]:.5f},{dest[1]:.5f}",
            flush=True,
        )
        ok, bad = warm(origin, dest, spots)
        warmed += ok
        missed += bad
    elapsed = time.perf_counter() - started
    print(f"warm {warmed} routes, {missed} missed, {elapsed:.0f}s", flush=True)


if __name__ == "__main__":
    main()
