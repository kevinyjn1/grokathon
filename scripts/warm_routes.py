#!/usr/bin/env python3
"""Fill the route cache at one request per second.

Legs: Ross and the Michigan Union to every scenic place, every scenic pair
under 4 km, and every scenic place to the 11 popular places. Also the table
calls a ride between those points makes, so a warm cache needs no outside
service. Public routers are paced inside routing.py.
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from ledger import init as init_ledger  # noqa: E402
from places import ROSS, UNION, popular, scenic  # noqa: E402
from routing import hav, route_leg, table  # noqa: E402

WAITS = (
    (42.28421, -83.74588),
    (42.27517, -83.74151),
    (42.29118, -83.71577),
)


def main():
    init_ledger()
    spots = scenic()
    doors = popular()
    vias = [(place["via"]["lat"], place["via"]["lng"]) for place in spots]
    pairs = []
    for origin in (ROSS, UNION):
        for via in vias:
            pairs.append((origin, via))
    for index, left in enumerate(vias):
        for right in vias[index + 1 :]:
            if hav(left, right) < 4000:
                pairs.append((left, right))
    for via in vias:
        for door in doors:
            pairs.append((via, (door["lat"], door["lng"])))
    cached = 0
    missed = 0
    for index, (start, end) in enumerate(pairs, start=1):
        leg = route_leg(start, end)
        if leg:
            cached += 1
        else:
            missed += 1
        print(f"leg {index}/{len(pairs)} {'ok' if leg else 'miss'}", flush=True)
    tables = 0
    table_miss = 0
    jobs = []
    for origin in (ROSS, UNION):
        for door in doors:
            jobs.append([origin, (door["lat"], door["lng"])] + vias)
        for wait in WAITS:
            jobs.append([wait, origin])
    for index, points in enumerate(jobs, start=1):
        matrix = table(points)
        if matrix:
            tables += 1
        else:
            table_miss += 1
        print(f"table {index}/{len(jobs)} {'ok' if matrix else 'miss'}", flush=True)
    print(f"warm {cached} legs, {missed} missed, {tables} tables, {table_miss} table misses")


if __name__ == "__main__":
    main()
