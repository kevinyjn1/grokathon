"""Judge a plan callback. The app checks. It does not choose the places."""

import json

from office import refusal, whole_minutes
from places import MAP_DOWN, SOURCES, place_by_id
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


def _route(ride, body):
    origin = (ride["pickup_lat"], ride["pickup_lng"])
    dest = (ride["dest_lat"], ride["dest_lng"])
    direct_minutes = int(ride["direct_minutes"])
    spare = int(body["understood"]["spareMinutes"])
    kept = []
    for option in body["options"]:
        name = option["name"].strip()
        if not option["via"]:
            leg = route_leg(origin, dest)
            if not leg:
                return "fail", MAP_DOWN
            routed = {
                "minutes": max(1, int(round(leg["seconds"] / 60))) if leg["seconds"] else 0,
                "kilometres": round(leg["meters"] / 1000, 2),
                "doubled": 0,
            }
            # The direct leg is the baseline, so it does not count as extra.
            routed["minutes"] = direct_minutes
            extra = 0
        else:
            vias = []
            for place_id in option["via"]:
                point = _ride_point(ride, place_id)
                if point is None:
                    return "refuse", f"{place_id} was not in the places sent. Use only those ids."
                vias.append(point)
            routed = route_via(origin, vias, dest)
            if not routed:
                continue
            if routed["doubled"] > 150:
                where = place_by_id(option["via"][0])
                spot = where["name"] if where else option["via"][0]
                remember_bad_places(origin, dest, option["via"])
                return "refuse", (
                    f"{name} has to turn around at {spot}. Use another place or another order."
                )
            extra = routed["minutes"] - direct_minutes
            if extra < 0:
                extra = 0
            if extra < 2:
                return "refuse", (
                    "This option is the direct drive under another name. "
                    "Use places that add at least 3 minutes."
                )
            if extra > spare + 2:
                return "refuse", (
                    f"{name} takes {extra} extra minutes and the rider has {spare}. "
                    "Use places with a smaller detour or drop it."
                )
        names = []
        for place_id in option["via"]:
            place = place_by_id(place_id)
            names.append(place["name"] if place else place_id)
        price = fare(direct_minutes, extra)
        line = f"{routed['minutes']} minutes" if extra == 0 else (
            f"{routed['minutes']} minutes, {extra} more than the direct drive"
        )
        kept.append(
            {
                "name": name,
                "pitch": option["pitch"].strip(),
                "via": list(option["via"]),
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
    recommend = body["recommend"]
    if recommend not in {item["name"] for item in kept}:
        direct = next(item["name"] for item in kept if not item["via"])
        recommend = direct
    return "options", {
        "options": kept,
        "recommend": recommend,
        "reason": body["reason"].strip(),
        "checked": body.get("checked") or [],
        "remembered": body.get("remembered") or "",
        "urgent": bool(body["urgent"]),
        "understood": body["understood"],
    }


def explain(ride_id, detail):
    return refusal("intake", ride_id, detail)
