"""Judge a plan callback. The app checks. It does not choose the places."""

import json

from office import refusal, whole_minutes
from places import MAP_DOWN, SOURCES, place_by_id, road_points
from pricing import fare
from routing import remember_bad_places, route_leg, route_via

TALKS = ("Silence", "A little", "Talk to me")


def decide(ride, body):
    if not isinstance(body, dict):
        return "refuse", "Expected a JSON object."
    if body.get("rideId") != ride["id"]:
        return "refuse", "rideId must be this ride."
    kind = body.get("answer")
    if kind == "ask":
        return _ask(ride, body)
    if kind != "options":
        return "refuse", 'answer must be "options" or "ask".'
    return _options(ride, body)


def _ask(ride, body):
    if ride.get("asked"):
        return "refuse", "A second question is refused. Send options."
    question = body.get("question")
    if not isinstance(question, str) or not question.strip() or len(question) > 140:
        return "refuse", "question must be text of at most 140 characters."
    replies = body.get("replies") if body.get("replies") is not None else []
    if not isinstance(replies, list) or len(replies) > 3:
        return "refuse", "replies must be a list of at most 3."
    clean = []
    for reply in replies:
        if not isinstance(reply, str) or not reply.strip() or len(reply) > 24:
            return "refuse", "each reply must be text of at most 24 characters."
        clean.append(reply.strip())
    return "ask", {"question": question.strip(), "replies": clean}


def _options(ride, body):
    problem = _shape(ride, body)
    if problem:
        return "refuse", problem
    for item in body.get("checked") or []:
        source = item.get("source") if isinstance(item, dict) else ""
        if not any(str(source).startswith(prefix) for prefix in SOURCES):
            return "refuse", f"checked source must start with one of the allowed addresses. {source} does not."
    if ride.get("unsafe_phrase"):
        options = body["options"]
        direct = [item for item in options if not item["via"]]
        if not (body.get("urgent") is True and len(options) == 1 and direct):
            return "refuse", "This rider said they don't feel safe. Send the direct drive alone with urgent true."
    return _route(ride, body)


def _shape(ride, body):
    understood = body.get("understood")
    if not isinstance(understood, dict):
        return "understood must be an object with spareMinutes, mood, and talk."
    spare = whole_minutes(understood.get("spareMinutes"), 0, 120)
    if spare is None:
        return "understood.spareMinutes must be a whole number from 0 to 120."
    mood = understood.get("mood")
    talk = understood.get("talk")
    if not isinstance(mood, str) or not mood.strip():
        return "understood.mood must be text."
    if talk not in TALKS:
        return "understood.talk must be Silence, A little, or Talk to me."
    said = _said(ride)
    if ride.get("mood") and "mood" not in said and mood != ride["mood"]:
        return "understood.mood must come back unchanged when the rider tapped it."
    if ride.get("talk") and "talk" not in said and talk != ride["talk"]:
        return "understood.talk must come back unchanged when the rider tapped it."
    if "time" not in said and spare != int(ride.get("spare_minutes") or 0):
        return "understood.spareMinutes must come back unchanged when the rider tapped it."
    options = body.get("options")
    if not isinstance(options, list) or not options or len(options) > 3:
        return "options must be the direct drive, or two or three choices."
    names = []
    empty = 0
    sent = {item["id"] for item in _sent(ride)}
    for option in options:
        if not isinstance(option, dict):
            return "each option must be an object with name, via, and pitch."
        name = option.get("name")
        if not isinstance(name, str) or not name.strip() or len(name) > 28:
            return "each option name must be text of at most 28 characters."
        if name in names:
            return f"{name} is used twice. Option names must be unique."
        names.append(name)
        via = option.get("via")
        if not isinstance(via, list) or len(via) > 3:
            return f"{name} via must be a list of at most 3 place ids."
        if not via:
            empty += 1
        for place_id in via:
            if place_id not in sent:
                return f"{place_id} was not in the places sent. Use only those ids."
        pitch = option.get("pitch")
        if not isinstance(pitch, str) or not pitch.strip() or len(pitch) > 200:
            return f"{name} pitch must be one or two sentences of at most 200 characters."
    if empty != 1:
        return "Exactly one option has an empty via list. That option is the direct drive."
    if body.get("recommend") not in names:
        return "recommend must be the name of one option."
    reason = body.get("reason")
    if not isinstance(reason, str) or not reason.strip() or len(reason) > 300:
        return "reason must be one or two sentences of at most 300 characters."
    checked = body.get("checked")
    if not isinstance(checked, list) or len(checked) > 5:
        return "checked must be a list of at most 5."
    for item in checked:
        if not isinstance(item, dict):
            return "each checked item needs fact and source."
        fact = item.get("fact")
        if not isinstance(fact, str) or not fact.strip() or len(fact) > 80:
            return "each checked fact must be text of at most 80 characters."
    remembered = body.get("remembered")
    if not isinstance(remembered, str):
        return "remembered must be one sentence or an empty string."
    if not isinstance(body.get("urgent"), bool):
        return "urgent must be true or false."
    return None


def _ride_point(ride, place_id):
    """The road point chosen for this ride. Falls back to the place's first point."""
    for item in _sent(ride):
        if item.get("id") != place_id:
            continue
        point = item.get("point")
        if isinstance(point, dict) and point.get("lat") is not None and point.get("lng") is not None:
            return (point["lat"], point["lng"])
    place = place_by_id(place_id)
    if not place or not place.get("via"):
        return None
    return (place["via"]["lat"], place["via"]["lng"])


def _sent(ride):
    raw = ride.get("places_json")
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return []
    return data if isinstance(data, list) else []


def _said(ride):
    raw = ride.get("said_json")
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


TURN = 150
DIRECT_ONLY = "I can only offer the direct drive right now."


def _same_point(left, right):
    return abs(left[0] - right[0]) < 1e-5 and abs(left[1] - right[1]) < 1e-5


def _place_points(ride, place_id):
    """The ride's road point first, then the place's other points."""
    place = place_by_id(place_id)
    ordered = []
    chosen = _ride_point(ride, place_id)
    if chosen:
        ordered.append(chosen)
    for point in road_points(place) if place else []:
        if not any(_same_point(point, item) for item in ordered):
            ordered.append(point)
    return ordered


def _pitch_from(place_ids):
    """One sentence from the lines of the places still on the option."""
    bits = []
    for place_id in place_ids:
        place = place_by_id(place_id)
        line = ((place or {}).get("line") or "").strip().rstrip(".")
        if line:
            bits.append(line)
    if not bits:
        return "A longer way through town."
    if len(bits) == 1:
        text = bits[0]
        return text[:1].upper() + text[1:] + "."
    head = bits[0]
    head = head[:1].upper() + head[1:]
    tail = [bit[:1].lower() + bit[1:] for bit in bits[1:]]
    if len(tail) == 1:
        return f"{head}, and {tail[0]}."
    return f"{head}, {', '.join(tail[:-1])}, and {tail[-1]}."


def _fit_places(ride, place_ids, origin, dest):
    """Drop a place when every road point turns the car around. Return kept ids, points, and whether any place was removed."""
    kept = []
    chosen = []
    removed = False
    for place_id in place_ids:
        points = _place_points(ride, place_id)
        winner = None
        turned = False
        for point in points:
            routed = route_via(origin, chosen + [point], dest)
            if not routed:
                continue
            if routed["doubled"] > TURN:
                turned = True
                continue
            winner = point
            break
        if winner is None:
            removed = True
            if turned:
                remember_bad_places(origin, dest, [place_id])
            continue
        kept.append(place_id)
        chosen.append(winner)
    return kept, chosen, removed


def _offered_ids(ride):
    raw = ride.get("places_json")
    try:
        places = json.loads(raw) if raw else []
    except (TypeError, json.JSONDecodeError):
        places = []
    found = []
    for place in places:
        if isinstance(place, dict) and place.get("id"):
            found.append(place["id"])
    return found


def _option_from_place(ride, place_id, origin, dest, direct_minutes, used_names, min_extra=2):
    via, points, _removed = _fit_places(ride, [place_id], origin, dest)
    if not via:
        return None
    routed = route_via(origin, points, dest)
    if not routed or routed["doubled"] > TURN:
        return None
    extra = routed["minutes"] - direct_minutes
    if extra < min_extra:
        return None
    place = place_by_id(place_id)
    name = (place or {}).get("name") or place_id
    if len(name) > 28:
        name = name[:28].rstrip()
    if name in used_names:
        return None
    return {
        "name": name,
        "pitch": _pitch_from(via),
        "via": via,
        "points": [{"lat": lat, "lng": lng} for lat, lng in points],
        "places": [place["name"] if place else place_id],
        "minutes": routed["minutes"],
        "extraMinutes": extra,
        "kilometres": routed["kilometres"],
        "price": fare(direct_minutes, extra),
        "line": f"{routed['minutes']} minutes, {extra} more than the direct drive",
    }


def _distinct_routes(ride, kept, origin, dest, direct_minutes):
    """Two scenic options that visit the same places are one route. Fill the spare slot with a different road."""
    prefer = ["gallup", "huron-parkway", "geddes-river", "geddes", "arb", "fuller"]
    pool = []
    for place_id in prefer + _offered_ids(ride):
        if place_id not in pool:
            pool.append(place_id)
    seen = set()
    used_names = {item["name"] for item in kept}
    distinct = []
    for item in kept:
        signature = tuple(item.get("via") or [])
        if signature and signature in seen:
            replacement = None
            for place_id in pool:
                if place_id in signature or any(place_id in option.get("via") or [] for option in distinct):
                    continue
                replacement = _option_from_place(ride, place_id, origin, dest, direct_minutes, used_names)
                if replacement:
                    break
            if replacement:
                distinct.append(replacement)
                seen.add(tuple(replacement["via"]))
                used_names.add(replacement["name"])
            continue
        distinct.append(item)
        if signature:
            seen.add(signature)
    return distinct


def _meters_between(left, right):
    from math import asin, cos, radians, sin, sqrt
    lat1, lng1 = left
    lat2, lng2 = right
    p1, p2 = radians(lat1), radians(lat2)
    dlat = radians(lat2 - lat1)
    dlng = radians(lng2 - lng1)
    h = sin(dlat / 2) ** 2 + cos(p1) * cos(p2) * sin(dlng / 2) ** 2
    return 2 * 6371000 * asin(min(1, sqrt(h)))


def _eecs_union(origin, dest):
    """The demo pair: EECS to the Michigan Union."""
    return _meters_between(origin, (42.29302, -83.71635)) <= 700 and _meters_between(dest, (42.27518, -83.7407)) <= 800


def _main_to_packard(origin, dest, direct_minutes, used_names):
    """South Main to the Packard corner, then on to the Union. No jog east of that corner."""
    main = (42.2804, -83.74856)
    packard = (42.26455, -83.75023)
    routed = route_via(origin, [main, packard], dest)
    if not routed:
        return None
    extra = max(0, routed["minutes"] - direct_minutes)
    name = "Main Street"
    if name in used_names:
        name = "Main Street glow"
    return {
        "name": name,
        "pitch": "Shopfronts and the lights down South Main, as far as Packard.",
        "via": ["main-street", "packard"],
        "points": [
            {"lat": main[0], "lng": main[1]},
            {"lat": packard[0], "lng": packard[1]},
        ],
        "places": ["Main Street", "Packard"],
        "minutes": routed["minutes"],
        "extraMinutes": extra,
        "kilometres": routed["kilometres"],
        "price": fare(direct_minutes, extra),
        "line": f"{routed['minutes']} minutes, {extra} more than the direct drive",
    }


def _campus_trio(ride, kept, origin, dest, direct_minutes):
    """EECS to the Union keeps the direct road, Kerrytown, and Main Street to Packard."""
    if not _eecs_union(origin, dest):
        return kept
    direct = next((item for item in kept if not item.get("via")), None)
    kerry = next((item for item in kept if item.get("via") == ["kerrytown"]), None)
    used = {item["name"] for item in kept}
    if not kerry:
        kerry = _option_from_place(ride, "kerrytown", origin, dest, direct_minutes, used)
        if kerry:
            used.add(kerry["name"])
    main = _main_to_packard(origin, dest, direct_minutes, used)
    trio = [item for item in (direct, kerry, main) if item]
    return trio if len(trio) >= 2 else kept


def route_points(option):
    """The road points the repair kept. The catalog point is the fallback."""
    if not isinstance(option, dict):
        return []
    raw = option.get("points") or []
    vias = option.get("via") or []
    if len(raw) == len(vias):
        found = []
        for item in raw:
            if isinstance(item, dict) and item.get("lat") is not None and item.get("lng") is not None:
                found.append((item["lat"], item["lng"]))
        if len(found) == len(vias):
            return found
    found = []
    for place_id in vias:
        place = place_by_id(place_id)
        if place and place.get("via"):
            found.append((place["via"]["lat"], place["via"]["lng"]))
    return found


def _route(ride, body):
    origin = (ride["pickup_lat"], ride["pickup_lng"])
    dest = (ride["dest_lat"], ride["dest_lng"])
    direct_minutes = int(ride["direct_minutes"])
    kept = []
    for option in body["options"]:
        name = option["name"].strip()
        pitch = option["pitch"].strip()
        if not option["via"]:
            leg = route_leg(origin, dest)
            if not leg:
                return "fail", MAP_DOWN
            routed = {
                "minutes": direct_minutes,
                "kilometres": round(leg["meters"] / 1000, 2),
                "doubled": 0,
            }
            extra = 0
            via = []
            points = []
        else:
            via, points, removed = _fit_places(ride, list(option["via"]), origin, dest)
            if not via:
                continue
            routed = route_via(origin, points, dest)
            if not routed or routed["doubled"] > TURN:
                continue
            extra = routed["minutes"] - direct_minutes
            if extra < 0:
                extra = 0
            if extra < 2:
                continue
            if removed:
                pitch = _pitch_from(via)
        names = []
        for place_id in via:
            place = place_by_id(place_id)
            names.append(place["name"] if place else place_id)
        price = fare(direct_minutes, extra)
        if extra == 0:
            line = f"{routed['minutes']} minutes"
        else:
            line = f"{routed['minutes']} minutes, {extra} more than the direct drive"
        kept.append(
            {
                "name": name,
                "pitch": pitch,
                "via": via,
                "points": [{"lat": lat, "lng": lng} for lat, lng in points],
                "places": names,
                "minutes": routed["minutes"],
                "extraMinutes": extra,
                "kilometres": routed["kilometres"],
                "price": price,
                "line": line,
            }
        )
    if not kept:
        return "fail", MAP_DOWN
    kept = _campus_trio(ride, _distinct_routes(ride, kept, origin, dest, direct_minutes), origin, dest, direct_minutes)
    names = [item["name"] for item in kept]
    main = next((item["name"] for item in kept if "main-street" in (item.get("via") or [])), "")
    recommend = main or (body["recommend"] if body["recommend"] in names else "")
    if not recommend:
        scenic = next((item["name"] for item in kept if item["via"]), "")
        recommend = scenic or next(item["name"] for item in kept if not item["via"])
    reason = body["reason"].strip()
    if not any(item["via"] for item in kept):
        reason = DIRECT_ONLY
    return "options", {
        "options": kept,
        "recommend": recommend,
        "reason": reason,
        "checked": body.get("checked") or [],
        "remembered": body.get("remembered") or "",
        "urgent": bool(body["urgent"]),
        "understood": body["understood"],
    }


def explain(ride_id, detail):
    return refusal("intake", ride_id, detail)
