#!/usr/bin/env python3
"""Check the places for the trips Dennis shows, and keep the clean ones.

A place is checked only when its detour is between 2 and 25 minutes. The
twelve shortest are built the same way as a final route. One request per
second, inside routing.py. A trip on the command line is checked alone:

    python3 scripts/warm_routes.py 42.2727,-83.7375 42.2912,-83.7158
"""

import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ledger import init as init_ledger  # noqa: E402
from places import DUDERSTADT, ROSS, popular  # noqa: E402
from routing import check_places  # noqa: E402


def door(place_id):
    for place in popular():
        if place["id"] == place_id:
            return (place["lat"], place["lng"])
    raise SystemExit(f"missing popular place {place_id}")


def default_trips():
    return (
        ("Ross to Duderstadt", ROSS, DUDERSTADT),
        ("Duderstadt to Ross", DUDERSTADT, ROSS),
        ("Ross to EECS", ROSS, door("eecs")),
        ("Ross to Kerrytown", ROSS, door("kerrytown")),
        ("Ross to Pierpont", ROSS, door("pierpont")),
        ("Ross to Gallup", ROSS, door("gallup")),
        ("Union to Stadium", door("union"), door("big-house")),
        ("Kerrytown to EECS", door("kerrytown"), door("eecs")),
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


def warm(origin, dest):
    rows = check_places(origin, dest)
    if not rows:
        print("  nothing new to check", flush=True)
        return 0, 0
    warmed = 0
    missed = 0
    for row in rows:
        point = row["point"]
        if row["flag"] == "miss":
            missed += 1
        elif row["flag"] == "ok":
            warmed += 1
        print(
            f"  {row['id']} +{row['detour']} min {point[0]:.5f},{point[1]:.5f} {row['flag']}",
            flush=True,
        )
    return warmed, missed


def main():
    started = time.perf_counter()
    init_ledger()
    jobs = trips_from_argv(sys.argv)
    warmed = 0
    missed = 0
    for name, origin, dest in jobs:
        print(
            f"trip {name} {origin[0]:.5f},{origin[1]:.5f} -> {dest[0]:.5f},{dest[1]:.5f}",
            flush=True,
        )
        ok, bad = warm(origin, dest)
        warmed += ok
        missed += bad
    elapsed = time.perf_counter() - started
    print(f"warm {warmed} routes, {missed} missed, {elapsed:.0f}s", flush=True)


if __name__ == "__main__":
    main()
