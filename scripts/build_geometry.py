#!/usr/bin/env python3
"""Precompute scenic vs fastest polylines for Lumen.

Scenic lines are traced from OpenStreetMap ways (via Overpass) and the public
OSRM driving service. Fastest lines are OSRM's fastest drive between the same
endpoints. Output is committed as data/geometry.json so the app does not call
either service at runtime.

Re-run: python3 scripts/build_geometry.py
Requires the cached road extracts in /tmp from the original research session,
and network access to router.project-osrm.org. If those caches are gone, the
committed data/geometry.json is the source of truth.
"""

from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "geometry.json"


def dist(a, b) -> float:
    lat = (a[0] + b[0]) / 2
    dy = (a[0] - b[0]) * 111320
    dx = (a[1] - b[1]) * 111320 * math.cos(math.radians(lat))
    return math.hypot(dx, dy)


def get(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "LumenRidesHackathon/1.0"})
    with urllib.request.urlopen(req, timeout=45) as res:
        return json.loads(res.read().decode())


def osrm(coords: list[tuple[float, float]]):
    path = ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in coords)
    data = get(
        "https://router.project-osrm.org/route/v1/driving/"
        + path
        + "?overview=full&geometries=geojson&steps=true"
    )
    if data.get("code") != "Ok":
        raise SystemExit(data)
    route = data["routes"][0]
    line = [(c[1], c[0]) for c in route["geometry"]["coordinates"]]
    steps = []
    for leg in route["legs"]:
        for step in leg["steps"]:
            maneuver = step["maneuver"]
            steps.append(
                {
                    "type": maneuver.get("type"),
                    "name": step.get("name") or step.get("ref") or "",
                    "meters": step.get("distance") or 0,
                }
            )
    return {"line": line, "meters": route["distance"], "steps": steps}


def simplify(line, min_m=42, max_pts=180):
    pts = [(p[0], p[1]) for p in line]
    if len(pts) < 3:
        return [[round(p[0], 6), round(p[1], 6)] for p in pts]
    kept = [pts[0]]
    for point in pts[1:]:
        if dist(kept[-1], point) >= min_m:
            kept.append(point)
    if kept[-1] != pts[-1]:
        kept.append(pts[-1])
    if len(kept) > max_pts:
        step = (len(kept) - 1) / (max_pts - 1)
        kept = [kept[round(i * step)] for i in range(max_pts - 1)] + [kept[-1]]
    return [[round(p[0], 6), round(p[1], 6)] for p in kept]


def miles(line) -> float:
    if len(line) < 2:
        return 0.0
    total = sum(dist(line[i], line[i + 1]) for i in range(len(line) - 1))
    return round(total / 1609.344, 1)


def nearest(line, lat, lng):
    best = min(line, key=lambda p: dist(p, (lat, lng)))
    return {"lat": best[0], "lng": best[1]}


def wp(line, lat, lng, instruction):
    point = nearest(line, lat, lng)
    point["instruction"] = instruction
    return point


def along(line, fraction, instruction):
    index = min(len(line) - 1, max(0, round((len(line) - 1) * fraction)))
    point = line[index]
    return {"lat": point[0], "lng": point[1], "instruction": instruction}


def main():
    draft = json.load(open("/tmp/geometry-draft.json"))
    parts = json.load(open("/tmp/scenic-parts.json"))
    chains = json.load(open("/tmp/aa-chains.json"))

    lights_scenic = draft["lights"]["scenic"]
    lights_fast = draft["lights"]["fast"]
    huron_scenic = draft["huron"]["scenic"]
    huron_fast = draft["huron"]["fast"]

    # Argo → Island Drive → Fuller → Parker Mill, vs the direct parkway.
    gallup_fast = draft["gallup"]["fast"]
    start = (gallup_fast[0][0], gallup_fast[0][1])
    end = (gallup_fast[-1][0], gallup_fast[-1][1])
    fuller = sorted((tuple(p) for p in parts["fuller"]), key=lambda p: p[1])
    gallup_res = osrm(
        [
            start,
            (42.28700, -83.73410),  # Island Drive
            fuller[len(fuller) // 2],
            fuller[-1],
            (42.276362, -83.697507),
            end,
        ]
    )
    gallup_names = " ".join(step["name"] for step in gallup_res["steps"])
    gallup_ok = "Island Drive" in gallup_names and "Red Fox" not in gallup_names
    gallup_scenic = simplify(gallup_res["line"]) if gallup_ok else gallup_fast
    print("GALLUP", "ok" if gallup_ok else "FALLBACK", f"{miles(gallup_scenic)} mi")
    for step in gallup_res["steps"]:
        if step["meters"] > 150:
            print(f"  {step['name'] or '—':32} {step['meters']:.0f}m")

    # Barton Drive (the public edge of Barton Hills) plus the first miles of
    # the river road. Approach from the Arb only if OSRM stays off the freeway.
    barton = [tuple(p) for p in chains["Barton Drive"][0]]
    if barton[0][1] < barton[-1][1]:
        barton = list(reversed(barton))  # east (Plymouth) -> west (dam)
    # Drop the Plymouth intersection itself; start where the road is Barton Drive.
    barton_body = barton[6:] if len(barton) > 12 else barton
    huron_pts = [tuple(p) for p in huron_scenic]
    walked = 0.0
    huron_bit = [huron_pts[0]]
    for prev, nxt in zip(huron_pts, huron_pts[1:]):
        huron_bit.append(nxt)
        walked += dist(prev, nxt)
        if walked > 4800:
            break
    approach = osrm([(42.279076, -83.722375), barton_body[0]])
    approach_names = " ".join(step["name"] for step in approach["steps"])
    freeway = any(token in approach_names for token in ("M 14", "I 94", "US 23"))
    arb_ok = (not freeway) and approach["meters"] < 9000
    print("ARB approach", "ok" if arb_ok else "SKIP", f"{approach['meters']/1609:.1f} mi :: {approach_names[:180]}")
    if arb_ok:
        arb_line = approach["line"] + list(barton_body) + huron_bit
        arb_start_label = "arb"
    else:
        arb_line = list(barton_body) + huron_bit
        arb_start_label = "barton"
    arb_scenic = simplify(arb_line, 48, 170)
    arb_fast_res = osrm([(arb_scenic[0][0], arb_scenic[0][1]), (arb_scenic[-1][0], arb_scenic[-1][1])])
    arb_fast = simplify(arb_fast_res["line"])
    print("ARB fast streets:")
    for step in arb_fast_res["steps"]:
        if step["meters"] > 200:
            print(f"  {step['name'] or '—':32} {step['meters']:.0f}m")

    # Geddes out to the countryside, with a Gale Road spur when it stays clean.
    geddes = [tuple(p) for p in parts["geddesAve"]]
    if geddes[0][1] > geddes[-1][1]:
        geddes = list(reversed(geddes))
    road = [tuple(p) for p in parts["geddesRoad"][0]]
    if road[0][1] > road[-1][1]:
        road = list(reversed(road))
    outbound = []
    for point in geddes + road:
        outbound.append(point)
        if point[1] > -83.655:
            break
    east = outbound[-1]
    gale = (42.29005, -83.65306)
    spur = osrm([east, gale])
    spur_names = " ".join(step["name"] for step in spur["steps"])
    gale_ok = (
        "Gale Road" in spur_names
        and spur["meters"] < 4500
        and not any(bad in spur_names for bad in ("Red Fox", "Great Hawk", "Stone Valley", "Meadow"))
    )
    print("GALE", "ok" if gale_ok else "SKIP", f"{spur['meters']/1609:.1f} mi :: {spur_names[:160]}")
    if gale_ok:
        spur_line = spur["line"]
        geddes_scenic = simplify(outbound + spur_line + list(reversed(spur_line)) + list(reversed(outbound)), 55, 200)
        geddes_variant = "gale"
    else:
        geddes_scenic = simplify(outbound + list(reversed(outbound)), 55, 200)
        geddes_variant = "out-and-back"
    geddes_fast_res = osrm([outbound[0], east])
    geddes_fast = simplify(geddes_fast_res["line"], 60, 140)

    def route(**kwargs):
        kwargs["scenicMiles"] = miles(kwargs["scenic"])
        kwargs["fastMiles"] = miles(kwargs["fast"])
        return kwargs

    lights = route(
        id="south-main-lights",
        name="South Main Street Holiday Lights",
        area="Downtown Ann Arbor",
        tagline="A slow loop through the lights on Main.",
        description="South on Main under the holiday lights, east on William, up State Street, and back along Huron to where you started. The fast way is a few blocks down Main. This is the long way around the district, taken at a crawl, with time to look.",
        mapNote="Gold is the downtown loop. The dashed line is the fastest cut, straight down Main.",
        minutes=50,
        priceCents=5500,
        featured=True,
        vibe="Holiday lights",
        pickupHint="120 S Main St, Ann Arbor",
        scenic=lights_scenic,
        fast=lights_fast,
        waypoints=[
            wp(lights_scenic, 42.28155, -83.74849, "Pull out from Main and Huron and head south into the lights."),
            wp(lights_scenic, 42.27769, -83.74905, "Slow through the bright stretch of South Main. Windows down if they want it."),
            wp(lights_scenic, 42.28016, -83.74085, "East on William, then north on State along the campus edge."),
            wp(lights_scenic, 42.28155, -83.74500, "West on Huron, back to Main. Same curb you left from."),
        ],
    )

    huron = route(
        id="huron-river",
        name="Huron River Drive",
        area="Ann Arbor to Dexter",
        tagline="The river road, not the freeway.",
        description="Where North Main becomes West Huron River Drive, follow the water past Barton Dam and the woods at Delhi, and turn around in Dexter. About ten miles out, the same road home. A rideshare would put you on M-14.",
        mapNote="Gold is West Huron River Drive. The dashed line is the fastest drive to the same turnaround: M-14 and I-94.",
        minutes=85,
        priceCents=9800,
        featured=False,
        vibe="Quiet",
        pickupHint="Barton Nature Area, Ann Arbor",
        scenic=huron_scenic,
        fast=huron_fast,
        waypoints=[
            wp(huron_scenic, 42.2992, -83.7466, "Join West Huron River Drive at the north end of Main."),
            wp(huron_scenic, 42.3084, -83.7544, "Pass Barton Dam. Keep the river on your left and don't rush the bends."),
            wp(huron_scenic, 42.3315, -83.8078, "Through the woods at Delhi Metropark."),
            wp(huron_scenic, 42.3478, -83.8842, "Dexter is the turnaround. Come back on this road, not the freeway."),
        ],
    )

    gallup = route(
        id="gallup-argo",
        name="Argo, Gallup & Parker Mill",
        area="Huron River parks",
        tagline="The parks along the water, in order.",
        description="Start at Argo Pond, drop onto Island Drive, then follow Fuller along the river through Gallup Park and on to Parker Mill. It's the east-side hour: water on one side, trees on the other, no errand at the end.",
        mapNote="Gold detours onto Island Drive and through the parks. The dashed line stays on Fuller and Geddes, which is the fast way to Parker Mill.",
        minutes=80,
        priceCents=8400,
        featured=False,
        vibe="Quiet",
        pickupHint="Argo Park, Ann Arbor",
        scenic=gallup_scenic,
        fast=gallup_fast,
        waypoints=[
            wp(gallup_scenic, *start, "Start at Argo Pond, off Swift and Broadway."),
            wp(gallup_scenic, 42.2870, -83.7341, "Island Drive is the scenic bit. Loop the island, then rejoin the river."),
            wp(gallup_scenic, 42.2764, -83.6975, "Through Gallup Park. Go slow past the livery."),
            wp(gallup_scenic, *end, "Parker Mill is the turnaround, under the trees."),
        ],
    )

    if geddes_variant == "gale":
        geddes_copy = dict(
            tagline="Geddes until the fields, then a little further.",
            description="Out Geddes Avenue and Geddes Road, past the parks and into Superior Township, where the canopy opens into fields. Up Gale Road for the view, then back the same lanes. The fast way stops at the overlook. This ride is the whole loop.",
            mapNote="Gold goes out Geddes, up Gale Road, and back. The dashed line is the fastest path to that overlook: Geddes only.",
        )
    else:
        geddes_copy = dict(
            tagline="Out Geddes until the houses stop.",
            description="Geddes Avenue through the Arb's edge, then Geddes Road east until Ann Arbor turns into fields. Out and back, on purpose. It's the same road a rideshare would use — taken slowly, both ways, with the windows cracked.",
            mapNote="Gold is Geddes out and back. The dashed line is the one-way fastest path to the same overlook.",
        )
    geddes_route = route(
        id="geddes-countryside",
        name="Geddes Road Countryside",
        area="Ann Arbor to Superior Township",
        minutes=90,
        priceCents=10500,
        featured=False,
        vibe="Quiet",
        pickupHint="Nichols Arboretum, 1610 Washington Heights",
        scenic=geddes_scenic,
        fast=geddes_fast,
        waypoints=[
            along(geddes_scenic, 0.02, "Pick up on Geddes by the Arb and head east."),
            along(geddes_scenic, 0.22, "Past Gallup the road quiets down. Keep it easy."),
            along(geddes_scenic, 0.48, "This is the countryside stretch. Fields, then the turn."),
            along(geddes_scenic, 0.78, "Head back west on the same lanes. No freeway."),
        ],
        **geddes_copy,
    )

    if arb_start_label == "arb":
        arb_copy = dict(
            name="The Arb & Barton Hills",
            area="Nichols Arboretum to the Huron",
            tagline="Through the Arb, then the river road.",
            description="From Nichols Arboretum over to Barton Drive, along the edge of Barton Hills to the dam, and a few quiet miles out Huron River Drive. The fast way cuts through town and up to the highway.",
            mapNote="Gold is the Arb connector, Barton Drive, and the river. The dashed line is the fastest drive to the same point.",
        )
        arb_wps = [
            along(arb_scenic, 0.0, "Start at Nichols Arboretum."),
            along(arb_scenic, 0.35, "Onto Barton Drive. The river is just below the road."),
            along(arb_scenic, 0.62, "Past the dam, join West Huron River Drive."),
            along(arb_scenic, 1.0, "Turn around here and come back the same way."),
        ]
    else:
        arb_copy = dict(
            name="Barton Hills & the Dam",
            area="Barton Drive to the Huron",
            tagline="The road along Barton Hills, then the river.",
            description="Barton Drive skirts Barton Hills along the water, drops past the dam, and continues onto Huron River Drive. Short in miles, long if you let it be. The fast alternative is up on M-14.",
            mapNote="Gold follows Barton Drive and the river road. The dashed line is the fastest drive, up on the highway.",
        )
        arb_wps = [
            along(arb_scenic, 0.0, "Start on Barton Drive where it meets Plymouth."),
            along(arb_scenic, 0.3, "Follow Barton Drive toward the dam. Slow on the curves."),
            along(arb_scenic, 0.62, "Past Barton Dam, join West Huron River Drive."),
            along(arb_scenic, 1.0, "Turn around on the river road and head back."),
        ]
    arb = route(
        id="arb-barton",
        minutes=75,
        priceCents=8600,
        featured=False,
        vibe="First date",
        pickupHint="Barton Drive & Plymouth Rd, Ann Arbor",
        scenic=arb_scenic,
        fast=arb_fast,
        waypoints=arb_wps,
        **arb_copy,
    )

    routes = [lights, huron, gallup, geddes_route, arb]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"routes": routes}, indent=2))
    print("\nWROTE", OUT)
    for item in routes:
        print(
            f"  {item['id']:22} scenic {item['scenicMiles']:4} mi ({len(item['scenic'])} pts)"
            f"  fast {item['fastMiles']:4} mi   {item['name']}"
        )


if __name__ == "__main__":
    main()
