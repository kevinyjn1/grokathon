const params = new URLSearchParams(location.search);
const demoAt = params.get("at");
let rideId = params.get("ride") || "";
let script = {};
let config = {};
let pickup = null;
let destination = null;
let quoteBody = null;
let lost = false;
let pickupPlaced = false;
let phase = "where";
let earlier = [];
let current = "";
let fact = "";
let ride = null;
let selected = "";
let results = [];
let introToken = 0;
let skipIntro = null;
let startedIntro = false;
let mapsOn = false;

const say = document.getElementById("say");
const replies = document.getElementById("replies");

function riderKey() {
  const key = localStorage.getItem("longway-rider");
  if (key) return key;
  const made = "rider-" + Math.random().toString(36).slice(2);
  localStorage.setItem("longway-rider", made);
  return made;
}

function fill(text, values) {
  return String(text || "").replace(/\{(\w+)\}/g, function (_, name) {
    return values[name] == null ? "" : values[name];
  });
}

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(function () { return {}; });
  if (!response.ok) throw new Error(body.error || "The office did not answer.");
  return body;
}

function clock() {
  const node = document.getElementById("clock");
  const now = new Date();
  let hour = now.getHours() % 12;
  if (!hour) hour = 12;
  node.textContent = hour + ":" + String(now.getMinutes()).padStart(2, "0") + (now.getHours() < 12 ? " AM" : " PM");
}

function address() {
  const url = new URL(location.href);
  if (demoAt) url.searchParams.set("at", demoAt);
  if (rideId) url.searchParams.set("ride", rideId);
  else url.searchParams.delete("ride");
  history.replaceState(null, "", url);
  if (window.parent !== window) {
    window.parent.postMessage({ type: "longway", rideId: rideId }, location.origin);
  }
}

function remember() {
  if (!rideId) return;
  sessionStorage.setItem("longway-step-" + rideId, JSON.stringify({
    phase: phase, earlier: earlier, current: current, fact: fact, selected: selected, startedIntro: startedIntro,
  }));
}

function restore(id) {
  const raw = sessionStorage.getItem("longway-step-" + id);
  if (!raw) return false;
  try {
    const saved = JSON.parse(raw);
    phase = saved.phase || phase;
    earlier = saved.earlier || [];
    current = saved.current || "";
    fact = saved.fact || "";
    selected = saved.selected || "";
    startedIntro = !!saved.startedIntro;
    return true;
  } catch (error) {
    return false;
  }
}

function pushEarlier(text, answer) {
  if (text) earlier.push({ text: text, answer: answer || "" });
  earlier = earlier.slice(-2);
}

function spot(id) {
  return ((ride && ride.spots) || []).find(function (item) { return item.id === id; });
}

function optionNamed(name) {
  return ((ride && ride.options) || []).find(function (item) { return item.name === name; });
}

function scenicOptions() {
  return ((ride && ride.options) || []).filter(function (item) { return item.via && item.via.length; });
}

function directOption() {
  return ((ride && ride.options) || []).find(function (item) { return !item.via || !item.via.length; });
}

function checkedLine(items) {
  const blob = (items || []).map(function (item) { return item.source || ""; }).join(" ");
  const words = [];
  if (blob.indexOf("weather.gov") >= 0) words.push("the weather");
  if (blob.indexOf("sunrise-sunset") >= 0) words.push("the light");
  if (blob.indexOf("a2gov") >= 0 || blob.indexOf("wcroads") >= 0) words.push("the roads");
  if (blob.indexOf("mgoblue") >= 0) words.push("the game");
  if (!words.length) return "";
  if (words.length === 1) return "Checked " + words[0] + ".";
  return "Checked " + words.slice(0, -1).join(", ") + " and " + words[words.length - 1] + ".";
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^api\./, "").replace(/^www\./, "");
  } catch (error) {
    return "";
  }
}

function chips(labels, onPick) {
  const row = document.createElement("div");
  row.className = "chips";
  labels.forEach(function (label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = label;
    button.addEventListener("click", function () { onPick(label); });
    row.appendChild(button);
  });
  replies.appendChild(row);
}

function notes(list) {
  const box = document.createElement("div");
  box.className = "notes";
  (list || []).forEach(function (text, index) {
    const row = document.createElement("p");
    const last = index === list.length - 1;
    row.className = last ? "note-row newest" : "note-row";
    row.textContent = text;
    box.appendChild(row);
  });
  replies.appendChild(box);
}

function paintSentence() {
  const node = document.getElementById("sentence");
  const next = current;
  if (node.dataset.text !== next) {
    node.dataset.text = next;
    node.classList.remove("rise");
    void node.offsetWidth;
    node.classList.add("rise");
  }
  node.textContent = next;
  node.classList.add("t22");
  node.classList.remove("t17");
  if (node.scrollHeight > 112) {
    node.classList.remove("t22");
    node.classList.add("t17");
  }
  document.getElementById("fact").textContent = fact;
  const box = document.getElementById("earlier");
  box.replaceChildren();
  const last = earlier[earlier.length - 1];
  if (last && last.text) {
    const line = document.createElement("p");
    line.className = "t13 muted earlier-line";
    line.textContent = last.text;
    box.appendChild(line);
  }
  if (last && last.answer) {
    const pill = document.createElement("span");
    pill.className = "answer-pill";
    pill.textContent = last.answer;
    box.appendChild(pill);
  }
  const working = phase === "looking" || phase === "finding";
  document.getElementById("work-dot").hidden = !working;
  document.getElementById("ask-pill").hidden = phase !== "ask";
  document.getElementById("speak").hidden = true;
  const secs = document.getElementById("secs");
  secs.textContent = (phase === "looking" || phase === "finding") && ride ? (ride.seconds || 0) + " s" : "";
}

function viewChips(left, place) {
  const route = document.getElementById("view-chip");
  const name = document.getElementById("place-chip");
  route.hidden = !left;
  route.textContent = left || "";
  name.hidden = !place;
  name.textContent = place || "";
}

function shortFor(sentence) {
  if (sentence === "Ross School of Business") return "Ross";
  const bare = String(sentence || "").replace(/^near /, "");
  const place = (config.popular || []).find(function (item) {
    return item.title === bare || item.title === sentence || item.name === bare;
  });
  return place ? place.name : (sentence || "");
}

function draw(spec) {
  if (spec.keepRoute) {
    const route = document.getElementById("view-chip");
    const place = document.getElementById("place-chip");
    viewChips(route.hidden ? "" : route.textContent, spec.place || (place.hidden ? "" : place.textContent));
  } else {
    viewChips(spec.chip || "", spec.place || "");
  }
  if (mapsOn && LongMap.draw(spec)) return;
  const plain = document.getElementById("plain");
  document.getElementById("gmap").hidden = true;
  document.getElementById("pano").hidden = true;
  document.getElementById("photo").hidden = true;
  plain.hidden = false;
  const a = spec.pickup;
  const b = spec.destination || spec.pickup;
  plain.innerHTML = "";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 328 300");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", "70");
  line.setAttribute("y1", "210");
  line.setAttribute("x2", "250");
  line.setAttribute("y2", "80");
  line.setAttribute("stroke", "#12251f");
  line.setAttribute("stroke-width", "2");
  if (spec.destination) svg.appendChild(line);
  [["70", "210", "#fff", "#12251f", spec.pickupName], ["250", "80", "#1f6f62", "#fff", spec.destinationName]].forEach(function (pin) {
    if (!pin[4] && pin[0] === "250" && !spec.destination) return;
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", pin[0]);
    dot.setAttribute("cy", pin[1]);
    dot.setAttribute("r", pin[0] === "70" ? "7" : "8");
    dot.setAttribute("fill", pin[2]);
    dot.setAttribute("stroke", pin[3]);
    dot.setAttribute("stroke-width", "3");
    svg.appendChild(dot);
    if (pin[4]) {
      const label = document.createElement("span");
      label.className = "pin-label plain-label";
      label.style.left = (Number(pin[0]) + 8) + "px";
      label.style.top = (Number(pin[1]) - 28) + "px";
      label.textContent = pin[4];
      plain.appendChild(label);
    }
  });
  plain.appendChild(svg);
  if (!a) plain.hidden = false;
}

async function showStreet(place) {
  document.getElementById("plain").hidden = true;
  document.getElementById("photo").hidden = true;
  if (mapsOn) {
    const ok = await LongMap.showPlace(place);
    if (ok) return;
  }
  const img = document.getElementById("photo");
  if (place && place.photo) {
    document.getElementById("gmap").hidden = true;
    document.getElementById("pano").hidden = true;
    img.hidden = false;
    img.src = place.photo;
    img.alt = place.name || "";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    img.classList.toggle("drift", !reduced);
    return;
  }
  draw({
    pickup: place ? { lat: place.lat, lng: place.lng } : pickup,
    pickupName: "",
    zoom: 16,
    keepRoute: true,
  });
}

function mapOf(mode) {
  const direct = quoteBody && quoteBody.path;
  const routes = [];
  if (mode === "where") {
    draw({
      pickup: pickup,
      pickupName: script.youAreHere,
      halo: true,
      zoom: 16,
    });
    return;
  }
  if (mode === "quote" || mode === "direct") {
    routes.push({ style: "direct", path: (quoteBody && quoteBody.path) || (ride && ride.directPath) || [], selected: false });
  }
  if (mode === "choose" || mode === "chosen") {
    let options = (ride && ride.options) || [];
    if (mode === "chosen") {
      const name = (ride && ride.chosen) || selected;
      options = options.filter(function (item) { return item.name === name; });
    }
    const ordered = options.filter(function (item) { return item.name !== selected; }).concat(options.filter(function (item) { return item.name === selected; }));
    ordered.forEach(function (item) {
      const scenic = item.via && item.via.length;
      routes.push({
        style: scenic ? "scenic" : "direct",
        path: item.path || [],
        selected: item.name === selected,
      });
    });
  }
  const driver = mode === "chosen" && ride && ride.driver && ride.driver.lat != null
    ? { lat: ride.driver.lat, lng: ride.driver.lng }
    : null;
  draw({
    pickup: (ride && ride.pickupPoint) || (quoteBody && quoteBody.pickup) || pickup,
    destination: (ride && ride.destinationPoint) || (quoteBody && quoteBody.destination) || destination,
    pickupName: (pickup && pickup.pin) || shortFor((ride && ride.pickupName) || (pickup && pickup.name) || "Ross"),
    destinationName: (destination && destination.pin) || shortFor((ride && ride.destination) || (destination && destination.name) || ""),
    routes: routes,
    driver: driver,
    driverName: driver ? ride.driver.name : "",
    chip: mode === "choose" ? ((ride.options || []).length + " routes") : "",
  });
  if (!direct && mode === "quote") return;
}

function render() {
  replies.replaceChildren();
  say.placeholder = phase === "where" ? script.placeholderWhere : phase === "choose" ? script.placeholderRoute : script.placeholderSay;
  paintSentence();
  if (phase === "where") {
    mapOf("where");
    if (results.length) {
      const card = document.createElement("div");
      card.className = "search-card";
      results.forEach(function (place) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "search-row";
        row.innerHTML = "<b></b><span></span>";
        row.querySelector("b").textContent = place.name;
        row.querySelector("span").textContent = place.detail || "";
        row.addEventListener("click", function () { chooseDestination(Object.assign({ picked: true }, place)); });
        card.appendChild(row);
      });
      replies.appendChild(card);
    } else {
      const six = (config.popular || []).slice(0, 6);
      chips(six.map(function (place) { return place.name; }), function (label) {
        const place = six.find(function (item) { return item.name === label; });
        if (place) chooseDestination(Object.assign({ picked: true }, place));
      });
    }
  } else if (phase === "time") {
    mapOf("quote");
    chips(script.timeChips, function (label) { answerTime(label, false); });
  } else if (phase === "mood") {
    mapOf("quote");
    chips(script.moodChips, function (label) { answerMood(label, false); });
  } else if (phase === "talk") {
    mapOf("quote");
    chips(script.talkChips, function (label) { answerTalk(label, false); });
  } else if (phase === "looking" || phase === "finding") {
    mapOf(phase === "finding" ? "chosen" : "quote");
    notes((ride && ride.notes) || []);
    const unanswered = ride && (ride.timedOut || ride.canRetry && ride.error === "The office is sorting out your ride." || (ride.seconds || 0) >= 120);
    if (ride && ride.canRetry && unanswered) {
      chips([script.tryAgain], function () { retryRide(); });
    }
  } else if (phase === "ask") {
    mapOf("quote");
    chips((ride && ride.replies) || [], function (label) { sendReply(label); });
  } else if (phase === "intro") {
    /* chips set by the introduction */
  } else if (phase === "choose") {
    mapOf("choose");
    chooser();
  } else if (phase === "assigned" || phase === "accepted" || phase === "started" || phase === "done" || phase === "holding") {
    mapOf("chosen");
    if (phase !== "holding" && phase !== "done") driverCard();
    if (phase === "done") chips([script.newRide], function () { fresh(); });
  }
  remember();
}

function chooser() {
  const card = document.createElement("div");
  card.className = "route-card";
  (ride.options || []).forEach(function (item) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "route-row" + (item.name === selected ? " on" : "");
    const scenic = item.via && item.via.length;
    row.innerHTML = '<i class="' + (scenic ? "sample dots" : "sample dash") + '"></i><span class="route-copy"><span class="route-name"><b></b><small></small></span></span><b class="price"></b>';
    row.querySelector("b").textContent = item.name;
    row.querySelector("small").textContent = (item.minutes || "") + " min";
    row.querySelector(".price").textContent = "$" + item.price;
    if (item.name === ride.recommend) {
      const pill = document.createElement("span");
      pill.className = "suggest";
      pill.textContent = "Grok suggests";
      row.querySelector(".route-copy").appendChild(pill);
    }
    row.addEventListener("click", function () {
      selected = item.name;
      render();
    });
    card.appendChild(row);
  });
  replies.appendChild(card);
  if (selected) {
    chips(["Book " + selected, script.showAgain], function (label) {
      if (label === script.showAgain) replay(selected);
      else book(selected);
    });
  }
}

function driverCard() {
  const driver = ride.driver || { name: ride.driverName || "", minutesAway: "", waitingAt: "" };
  const card = document.createElement("div");
  card.className = "driver-card";
  card.innerHTML = '<span class="avatar"></span><span class="driver-copy"><b></b><span class="t13 muted"></span></span><span class="when"><b></b><span>pickup</span></span>';
  card.querySelector(".avatar").textContent = (driver.name || "?").slice(0, 1);
  card.querySelector("b").textContent = driver.name || "";
  card.querySelector(".t13").textContent = "Coming from " + (driver.waitingAt || "a pinned place");
  card.querySelector(".when b").textContent = ride.pickupTime || "";
  replies.appendChild(card);
  const meta = document.createElement("p");
  meta.className = "t13 muted ride-meta";
  const chosen = optionNamed(ride.chosen) || {};
  meta.textContent = (ride.chosen || "") + ", " + (chosen.minutes || ride.scenicMinutes || "") + " minutes, $" + (ride.price || "");
  replies.appendChild(meta);
  const steps = document.createElement("ol");
  steps.className = "steps";
  ["Asked", "Route chosen", "Driver assigned", "On the way", "Arrived"].forEach(function (label, index) {
    const item = document.createElement("li");
    item.textContent = label;
    const now = { assigned: 2, accepted: 3, started: 3, done: 4 }[phase];
    if (index <= now) item.className = index === now ? "now" : "done";
    steps.appendChild(item);
  });
  replies.appendChild(steps);
}

function setSentence(text, nextFact) {
  if (current && current !== text) pushEarlier(current, "");
  current = text;
  fact = nextFact || "";
  shownAt = Date.now();
}

async function chooseDestination(place) {
  destination = { lat: place.lat, lng: place.lng, name: place.name };
  quoteBody = await api("/api/quote", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pickup: { lat: pickup.lat, lng: pickup.lng }, destination: { lat: place.lat, lng: place.lng } }),
  });
  const spoken = placeName(pickup);
  const pin = pickup && pickup.pin;
  pickup = quoteBody.pickup;
  pickup.name = spoken;
  pickup.pin = pin || shortFor(spoken);
  destination = quoteBody.destination;
  if (place.picked) {
    destination.name = place.title || place.name;
    destination.pin = place.name;
  } else {
    destination.name = (quoteBody.destination && quoteBody.destination.name) || place.name;
    destination.pin = shortFor(destination.name);
  }
  pushEarlier(current, place.picked ? place.name : destination.name);
  current = fill(script.time, { minutes: quoteBody.minutes });
  fact = "";
  phase = "time";
  results = [];
  say.value = "";
  render();
}

function answerTime(label, typed) {
  quoteBody.spareLabel = label;
  quoteBody.saidTime = typed ? label : "";
  quoteBody.spareMinutes = typed ? null : (label === "None" ? 0 : parseInt(label, 10));
  pushEarlier(current, label);
  current = script.mood;
  phase = "mood";
  say.value = "";
  render();
}

function answerMood(label, typed) {
  quoteBody.mood = typed ? "" : label;
  quoteBody.saidMood = typed ? label : "";
  pushEarlier(current, label);
  current = script.talk;
  phase = "talk";
  say.value = "";
  render();
}

function answerTalk(label, typed) {
  quoteBody.talk = typed ? "" : label;
  quoteBody.saidTalk = typed ? label : "";
  pushEarlier(current, label);
  current = script.looking;
  fact = "";
  phase = "looking";
  say.value = "";
  bookRide();
}

async function bookRide() {
  const said = {};
  if (quoteBody.saidTime) said.time = quoteBody.saidTime;
  if (quoteBody.saidMood) said.mood = quoteBody.saidMood;
  if (quoteBody.saidTalk) said.talk = quoteBody.saidTalk;
  const answers = { note: "", spareMinutes: quoteBody.spareMinutes == null ? 0 : quoteBody.spareMinutes };
  if (quoteBody.mood) answers.mood = quoteBody.mood;
  if (quoteBody.talk) answers.talk = quoteBody.talk;
  const body = await api("/api/rides", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pickup: { lat: pickup.lat, lng: pickup.lng, name: pickup.name },
      destination: { lat: destination.lat, lng: destination.lng, name: destination.name },
      answers: answers,
      said: said,
      riderKey: riderKey(),
    }),
  });
  ride = body;
  rideId = body.id;
  address();
  render();
  poll();
}

async function sendReply(text) {
  pushEarlier(current, text);
  current = script.looking;
  fact = "";
  phase = "looking";
  startedIntro = false;
  say.value = "";
  await api("/api/rides/" + rideId + "/reply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: text }),
  });
  render();
}

async function retryRide() {
  await api("/api/rides/" + rideId + "/retry", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
}

async function book(name) {
  introToken += 1;
  await api("/api/rides/" + rideId + "/choose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name }),
  });
  pushEarlier(current, name);
  current = script.booked;
  fact = "";
  phase = "finding";
  render();
}

async function fresh() {
  rideId = "";
  ride = null;
  destination = null;
  quoteBody = null;
  phase = "where";
  earlier = [];
  fact = "";
  results = [];
  startedIntro = false;
  lost = false;
  await locate();
  current = lost ? script.lost : fill(script.where, { place: placeName(pickup) });
  address();
  render();
}

function placeName(point) {
  const name = (point && point.name) || "";
  return name.replace(/^near /, "") || "Ross School of Business";
}

function hold(ms) {
  return new Promise(function (resolve) {
    const timer = setTimeout(resolve, ms);
    skipIntro = function () { clearTimeout(timer); resolve(); };
  });
}

function introChips(option) {
  replies.replaceChildren();
  chips([script.take, script.next, script.showMap], function (label) {
    if (label === script.take) book(option.name);
    else if (label === script.showMap) { introToken += 1; phase = "choose"; selected = ride.recommend || option.name; render(); }
    else if (skipIntro) skipIntro();
  });
}

async function playIntro(onlyName) {
  const token = ++introToken;
  startedIntro = true;
  phase = "intro";
  if (!onlyName && ride.remembered) {
    setSentence(ride.remembered, "");
    render();
    introChips(scenicOptions()[0] || directOption() || { name: "" });
    await hold(3000);
    if (token !== introToken) return;
  }
  const list = onlyName ? [optionNamed(onlyName)].filter(Boolean) : scenicOptions();
  for (let index = 0; index < list.length; index += 1) {
    const option = list[index];
    const places = (option.via || []).slice(0, 2).map(spot).filter(Boolean);
    const extra = option.extraMinutes || 0;
    setSentence(option.pitch || option.name, fill(script.fact, { minutes: option.minutes, extra: extra, price: option.price }));
    const count = scenicOptions().length + (directOption() ? 1 : 0);
    for (let placeIndex = 0; placeIndex < Math.max(places.length, 1); placeIndex += 1) {
      if (token !== introToken) return;
      viewChips("Route " + (index + 1) + " of " + count, places[placeIndex] ? places[placeIndex].name : "");
      render();
      introChips(option);
      if (places[placeIndex]) await showStreet(places[placeIndex]);
      await hold(6000);
    }
  }
  if (token !== introToken) return;
  if (!onlyName) {
    const straight = directOption();
    const minutes = straight ? straight.minutes : (ride.directMinutes || "");
    setSentence(fill(script.straight, { minutes: minutes }), "");
    viewChips("", "");
    render();
    if (straight) introChips(straight);
    mapOf("direct");
    await hold(3000);
  }
  if (token !== introToken) return;
  phase = "choose";
  selected = selected || ride.recommend || (directOption() && directOption().name) || "";
  setSentence(ride.reason || ride.riderLine || "", checkedLine(ride.checked));
  LongMap.stopTurn();
  render();
}

function replay(name) {
  playIntro(name);
}

async function poll() {
  if (!rideId) return;
  try {
    ride = await api("/api/rides/" + rideId);
  } catch (error) {
    return;
  }
  const status = ride.status;
  if (status === "asking" && phase !== "ask") {
    pushEarlier(current, "");
    current = ride.question || "";
    fact = "";
    ride.replies = ride.replies || [];
    phase = "ask";
    render();
  } else if (status === "choosing" && !startedIntro && phase !== "choose" && phase !== "intro") {
    playIntro(false);
  } else if ((status === "boarded" || status === "dispatching") && phase !== "finding" && phase !== "intro" && phase !== "choose") {
    phase = "finding";
    if (current !== script.booked) setSentence(script.booked, "");
    render();
  } else if (status === "holding") {
    phase = "holding";
    current = ride.riderLine || script.booked;
    fact = script.holdingFact;
    render();
  } else if (status === "assigned" && phase !== "assigned") {
    phase = "assigned";
    current = ride.riderLine || "";
    fact = "";
    render();
  } else if (status === "accepted") {
    phase = "accepted";
    current = fill(script.accepted, { driver: ride.driverName });
    render();
  } else if (status === "started") {
    phase = "started";
    current = fill(script.started, { route: ride.chosen });
    render();
  } else if (status === "completed" && phase !== "done") {
    phase = "done";
    current = fill(script.arrived, { price: ride.price });
    render();
  } else if (phase === "looking" || phase === "finding") {
    const limit = status === "planning" || status === "asking" ? 60 : 45;
    const late = status === "planning" || status === "asking" ? 120 : 90;
    const refused = ride.error === "The office is sorting out your ride.";
    if ((ride.seconds || 0) >= late || refused) {
      current = script.silent;
      fact = "";
    } else if ((ride.seconds || 0) >= limit) {
      fact = script.slow;
    }
    render();
  }
}

function onType(event) {
  const text = say.value.trim();
  if (phase === "where") {
    clearTimeout(window._search);
    window._search = setTimeout(async function () {
      if (!say.value.trim()) { results = []; render(); return; }
      const body = await api("/api/places/search?q=" + encodeURIComponent(say.value.trim()));
      results = body.places || [];
      render();
      say.value = text;
    }, 300);
    return;
  }
  if (phase === "choose" && text) {
    const found = (ride.options || []).find(function (item) { return item.name.toLowerCase() === text.toLowerCase(); });
    if (found && found.name !== selected) { selected = found.name; render(); say.value = text; }
  }
}

function onSend(event) {
  event.preventDefault();
  const text = say.value.trim();
  if (!text) return;
  if (phase === "where") {
    const place = results[0];
    if (place) chooseDestination(place);
    return;
  }
  if (phase === "time") answerTime(text, true);
  else if (phase === "mood") answerMood(text, true);
  else if (phase === "talk") answerTalk(text, true);
  else if (phase === "ask") sendReply(text);
  else if (phase === "choose") {
    const found = (ride.options || []).find(function (item) { return item.name.toLowerCase() === text.toLowerCase(); });
    if (found) { selected = found.name; say.value = ""; render(); }
  }
}

async function locate() {
  if (demoAt === "ross" || demoAt === "union") {
    const demo = (config.demoPickups || []).find(function (item) { return item.id === demoAt; });
    pickup = demo || { lat: 42.27274, lng: -83.73754, name: "Ross" };
    pickup.name = demoAt === "ross" ? "Ross School of Business" : "the Michigan Union";
    pickup.pin = demoAt === "ross" ? "Ross" : "Union";
    pickupPlaced = true;
    return;
  }
  const point = await new Promise(function (resolve) {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      function (pos) { resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
      function () { resolve(null); },
      { timeout: 4000 }
    );
  });
  const box = config.box || {};
  const inside = point && point.lat >= box.south && point.lat <= box.north && point.lng >= box.west && point.lng <= box.east;
  if (!inside) {
    lost = true;
    const ross = (config.demoPickups || []).find(function (item) { return item.id === "ross"; }) || { lat: 42.27274, lng: -83.73754 };
    pickup = { lat: ross.lat, lng: ross.lng, name: "Ross School of Business" };
    return;
  }
  const near = await api("/api/places/near?lat=" + point.lat + "&lng=" + point.lng);
  pickup = { lat: point.lat, lng: point.lng, name: (near.name || "").replace(/^near /, "") || "a pinned place" };
  pickupPlaced = true;
}

async function boot() {
  if (params.get("frame")) document.getElementById("shell").classList.add("frame");
  clock();
  setInterval(clock, 10000);
  script = await api("/bot/script.json");
  config = await api("/api/config");
  if (!config.googleMapsKey) mapsOn = false;
  else mapsOn = await LongMap.load(config.googleMapsKey);
  LongMap.listen(function (lat, lng) {
    if (phase !== "where") return;
    if (lost && !pickupPlaced) {
      pickup = { lat: lat, lng: lng, name: "Ross School of Business" };
      pickupPlaced = true;
      api("/api/places/near?lat=" + lat + "&lng=" + lng).then(function (body) {
        pickup.name = (body.name || "").replace(/^near /, "") || pickup.name;
        current = lost ? script.lost : fill(script.where, { place: placeName(pickup) });
        render();
      });
      return;
    }
    chooseDestination({ lat: lat, lng: lng, name: "a pinned place" });
  });
  if (rideId) {
    ride = await api("/api/rides/" + rideId);
    pickup = ride.pickupPoint;
    destination = ride.destinationPoint;
    quoteBody = { path: ride.directPath, minutes: ride.directMinutes, pickup: ride.pickupPoint, destination: ride.destinationPoint };
    const had = restore(rideId);
    if (!had) phaseFromRide();
    render();
    if (ride.status === "choosing" && phase === "intro") playIntro(false);
    poll();
  } else {
    await locate();
    current = lost ? script.lost : fill(script.where, { place: placeName(pickup) });
    render();
  }
  setInterval(poll, 1000);
}

function phaseFromRide() {
  const status = ride.status;
  earlier = [];
  if (ride.destination) earlier.push({ text: fill(script.where, { place: ride.pickupName || "Ross" }), answer: ride.destination });
  if (status === "planning") { phase = "looking"; current = script.looking; }
  else if (status === "asking") { phase = "ask"; current = ride.question || ""; }
  else if (status === "choosing") { phase = "choose"; startedIntro = true; selected = ride.recommend || ""; current = ride.reason || ride.riderLine || ""; fact = checkedLine(ride.checked); }
  else if (status === "boarded" || status === "dispatching") { phase = "finding"; current = script.booked; }
  else if (status === "holding") { phase = "holding"; current = ride.riderLine || ""; fact = script.holdingFact; }
  else if (status === "assigned") { phase = "assigned"; current = ride.riderLine || ""; }
  else if (status === "accepted") { phase = "accepted"; current = fill(script.accepted, { driver: ride.driverName }); }
  else if (status === "started") { phase = "started"; current = fill(script.started, { route: ride.chosen }); }
  else if (status === "completed") { phase = "done"; current = fill(script.arrived, { price: ride.price }); }
}

document.getElementById("answer").addEventListener("submit", onSend);
document.getElementById("say").addEventListener("keydown", function (event) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  onSend(event);
});
say.addEventListener("input", onType);
boot();
