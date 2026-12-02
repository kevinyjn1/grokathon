const params = new URLSearchParams(location.search);
const demoAt = params.get("at");
let rideId = params.get("ride") || "";
let script = {};
let config = {};
let pickup = null;
let destination = null;
let quoteBody = null;
let lost = false;
let phase = "where";
let current = "";
let fact = "";
let ride = null;
let selected = "";
let results = [];
let introToken = 0;
let skipIntro = null;
let startedIntro = false;
let mapsOn = false;
let searching = false;
let editing = "dest";
let placing = "";
let drove = false;

const say = document.getElementById("say");
const replies = document.getElementById("replies");
const startSay = document.getElementById("start-say");
const destSay = document.getElementById("dest-say");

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
  if (!response.ok) {
    const error = new Error(body.error || "The office did not answer.");
    error.body = body;
    throw error;
  }
  return body;
}

function address() {
  const url = new URL(location.href);
  if (demoAt) url.searchParams.set("at", demoAt);
  if (rideId) url.searchParams.set("ride", rideId);
  else url.searchParams.delete("ride");
  history.replaceState(null, "", url);
  if (window.parent !== window) window.parent.postMessage({ type: "longway", rideId: rideId }, location.origin);
}

function remember() {
  if (!rideId) return;
  sessionStorage.setItem("longway-step-" + rideId, JSON.stringify({
    phase: phase, current: current, fact: fact, selected: selected, startedIntro: startedIntro,
  }));
}

function restore(id) {
  const raw = sessionStorage.getItem("longway-step-" + id);
  if (!raw) return false;
  try {
    const saved = JSON.parse(raw);
    phase = saved.phase || phase;
    current = saved.current || "";
    fact = saved.fact || "";
    selected = saved.selected || "";
    startedIntro = !!saved.startedIntro;
    return true;
  } catch (error) {
    return false;
  }
}

function hav(a, b) {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function shortFor(sentence) {
  if (sentence === "Ross School of Business") return "Ross";
  const bare = String(sentence || "").replace(/^near /, "");
  const place = (config.popular || []).find(function (item) {
    return item.title === bare || item.title === sentence || item.name === bare;
  });
  return place ? place.name : (sentence || "");
}

function sentenceName(place) {
  return (place && (place.title || place.name)) || "";
}

function inBox(point) {
  const box = config.box || {};
  return point && point.lat >= box.south && point.lat <= box.north && point.lng >= box.west && point.lng <= box.east;
}

function pinIcon() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s6-6.2 6-10a6 6 0 1 0-12 0c0 3.8 6 10 6 10z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="11" r="1.6" fill="currentColor"/></svg>';
}

function sizeSheet() {
  const sheet = document.getElementById("sheet");
  const body = document.getElementById("sheet-body");
  const bar = document.getElementById("answer");
  if (searching || sheet.hidden) return;
  const barH = bar.hidden ? 0 : 60;
  const wanted = 20 + body.scrollHeight + barH;
  const next = Math.min(440, wanted);
  sheet.style.height = next + "px";
  body.style.maxHeight = Math.max(80, next - 20 - barH) + "px";
  const locate = document.getElementById("locate");
  locate.style.bottom = (next + 12) + "px";
  const mini = document.getElementById("minimap");
  mini.style.bottom = (next + 12) + "px";
  const place = document.getElementById("place-chip");
  place.style.bottom = (next + 16) + "px";
  if (window.LongMap && LongMap.cover) LongMap.cover(next);
}

function viewChips(left, place) {
  const route = document.getElementById("view-chip");
  const name = document.getElementById("place-chip");
  route.hidden = !left;
  route.textContent = left || "";
  name.hidden = !place;
  name.textContent = place || "";
}

function setSentence(text, nextFact) {
  current = text;
  fact = nextFact || "";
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

function suggestions() {
  return (config.popular || []).filter(function (place) {
    return pickup && hav(pickup, place) > 80;
  }).sort(function (a, b) {
    return hav(pickup, a) - hav(pickup, b);
  }).slice(0, 3);
}

function listRow(name, detail, onClick) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "list-row";
  row.innerHTML = '<span class="mark">' + pinIcon() + '</span><span><b></b><small></small></span>';
  row.querySelector("b").textContent = name;
  row.querySelector("small").textContent = detail || "";
  row.addEventListener("click", onClick);
  return row;
}

function chips(labels, onPick) {
  const box = document.createElement("div");
  box.className = "chips";
  labels.forEach(function (label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.textContent = label;
    button.addEventListener("click", function () { onPick(label); });
    box.appendChild(button);
  });
  replies.appendChild(box);
}

function notes(list) {
  const box = document.createElement("div");
  box.className = "notes";
  (list || []).forEach(function (text, index) {
    const row = document.createElement("p");
    row.className = index === list.length - 1 ? "note-row newest" : "note-row";
    row.textContent = text;
    box.appendChild(row);
  });
  replies.appendChild(box);
}

function mainButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "main-btn";
  button.textContent = label;
  button.addEventListener("click", onClick);
  replies.appendChild(button);
}

function showSearch(which) {
  if (rideId) return;
  searching = true;
  editing = which;
  placing = "";
  document.getElementById("search").hidden = false;
  document.getElementById("sheet").hidden = true;
  document.getElementById("search-title").textContent = script.planTitle;
  startSay.value = pickup ? pickup.name : "";
  destSay.value = destination ? destination.name : (which === "dest" ? say.value : "");
  paintEnds();
  (which === "start" ? startSay : destSay).focus();
  searchNow();
}

function closeSearch() {
  searching = false;
  document.getElementById("search").hidden = true;
  document.getElementById("sheet").hidden = false;
  render();
}

function paintEnds() {
  document.getElementById("end-start").classList.toggle("on", editing === "start");
  document.getElementById("end-dest").classList.toggle("on", editing === "dest");
  document.getElementById("start-mic").hidden = editing !== "start";
  document.getElementById("dest-mic").hidden = editing !== "dest";
}

function searchNow() {
  const field = editing === "start" ? startSay : destSay;
  clearTimeout(window._search);
  window._search = setTimeout(async function () {
    const text = field.value.trim();
    if (!text) { results = []; paintResults(); return; }
    try {
      const body = await api("/api/places/search?q=" + encodeURIComponent(text));
      results = body.places || [];
    } catch (error) {
      results = [];
    }
    paintResults();
  }, 300);
}

function paintResults() {
  const box = document.getElementById("search-results");
  box.replaceChildren();
  if (editing === "start") {
    box.appendChild(listRow(script.useLocation, script.useLocationDetail, function () { useMyLocation(); }));
  }
  results.forEach(function (place) {
    box.appendChild(listRow(sentenceName(place), place.detail || "", function () { pickEnd(place); }));
  });
  box.appendChild(listRow(script.setOnMap, script.setOnMapDetail, function () { armMap(); }));
}

function armMap() {
  placing = editing;
  searching = false;
  document.getElementById("search").hidden = true;
  document.getElementById("sheet").hidden = false;
  setSentence(placing === "start" ? script.tapPickup : script.tapDest, "");
  render();
}

async function pickEnd(place) {
  const named = {
    lat: place.lat, lng: place.lng,
    name: sentenceName(place),
    pin: place.name || sentenceName(place),
    picked: true,
  };
  if (!inBox(named)) { fact = script.outside; closeSearch(); return; }
  if (editing === "start") pickup = named;
  else destination = named;
  if (pickup && destination) await quoteBoth();
  else closeSearch();
}

async function quoteBoth() {
  try {
    quoteBody = await api("/api/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pickup: { lat: pickup.lat, lng: pickup.lng, name: pickup.name },
        destination: { lat: destination.lat, lng: destination.lng, name: destination.name },
      }),
    });
  } catch (error) {
    fact = (error.message || "").indexOf("Ann Arbor") >= 0 ? script.outside : "";
    closeSearch();
    return;
  }
  pickup.lat = quoteBody.pickup.lat;
  pickup.lng = quoteBody.pickup.lng;
  destination.lat = quoteBody.destination.lat;
  destination.lng = quoteBody.destination.lng;
  fact = "";
  phase = "time";
  setSentence(fill(script.time, { minutes: quoteBody.minutes }), "");
  closeSearch();
}

function mapSpec(mode) {
  const routes = [];
  if (mode === "quote" || mode === "direct") {
    routes.push({ style: "direct", path: (quoteBody && quoteBody.path) || (ride && ride.directPath) || [] });
  }
  if (mode === "choose" || mode === "chosen") {
    let options = (ride && ride.options) || [];
    if (mode === "chosen") {
      const name = (ride && ride.chosen) || selected;
      options = options.filter(function (item) { return item.name === name; });
    }
    const ordered = options.filter(function (item) { return item.name !== selected; }).concat(options.filter(function (item) { return item.name === selected; }));
    ordered.forEach(function (item) {
      routes.push({
        style: item.via && item.via.length ? "scenic" : "direct",
        path: item.path || [],
        selected: item.name === selected || item.name === (ride && ride.chosen),
      });
    });
  }
  const driver = mode === "chosen" && ride && ride.driver && ride.driver.lat != null ? ride.driver : null;
  return {
    pickup: (ride && ride.pickupPoint) || pickup,
    destination: (ride && ride.destinationPoint) || destination,
    pickupName: mode === "where" ? script.youAreHere : ((pickup && pickup.pin) || shortFor((ride && ride.pickupName) || (pickup && pickup.name))),
    destinationName: (destination && destination.pin) || shortFor((ride && ride.destination) || (destination && destination.name)),
    routes: routes,
    driver: driver,
    halo: mode === "where",
    zoom: mode === "where" ? 16 : 0,
    chip: mode === "choose" ? ((ride.options || []).length + " routes") : "",
  };
}

function drawMap(mode) {
  const spec = mapSpec(mode);
  viewChips(spec.chip, "");
  if (mapsOn && LongMap.draw(spec)) return;
  plainDraw(spec);
}

function plainDraw(spec) {
  document.getElementById("gmap").hidden = true;
  document.getElementById("pano").hidden = true;
  document.getElementById("photo").hidden = true;
  const plain = document.getElementById("plain");
  plain.hidden = false;
  plain.innerHTML = "";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 390 700");
  if (spec.destination) {
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", "80");
    line.setAttribute("y1", "220");
    line.setAttribute("x2", "300");
    line.setAttribute("y2", "120");
    line.setAttribute("stroke", "#12251f");
    line.setAttribute("stroke-width", "3");
    svg.appendChild(line);
  }
  [["80", "220", spec.pickupName], ["300", "120", spec.destination ? spec.destinationName : ""]].forEach(function (pin) {
    if (!pin[2]) return;
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", pin[0]);
    dot.setAttribute("cy", pin[1]);
    dot.setAttribute("r", "8");
    dot.setAttribute("fill", pin[0] === "80" ? "#fff" : "#1f6f62");
    dot.setAttribute("stroke", pin[0] === "80" ? "#12251f" : "#fff");
    dot.setAttribute("stroke-width", "3");
    svg.appendChild(dot);
  });
  plain.appendChild(svg);
}

function tripHead() {
  const trip = document.getElementById("trip");
  const show = destination && phase !== "where" && !placing;
  trip.hidden = !show;
  if (!show) return;
  document.getElementById("trip-name").textContent = (pickup.name || "") + " to " + (destination.name || "");
  const minutes = (quoteBody && quoteBody.minutes) || (ride && ride.directMinutes) || "";
  document.getElementById("trip-meta").textContent = fill(script.straightMin, { minutes: minutes });
  trip.disabled = !!rideId;
}

function paintWho(working) {
  const who = document.getElementById("who");
  const intro = phase === "intro";
  who.hidden = intro;
  document.getElementById("intro-title").hidden = !intro;
  document.getElementById("sentence").hidden = intro;
  document.getElementById("work-dot").hidden = !working;
  document.getElementById("secs").textContent = working && ride ? (ride.seconds || 0) + " s" : "";
  const node = document.getElementById("sentence");
  node.textContent = current;
  node.classList.toggle("plain", phase === "choose");
  document.getElementById("fact").textContent = fact || "";
  const bar = document.getElementById("answer");
  bar.hidden = false;
  if (phase === "where" && !placing) say.placeholder = script.placeholderWhere;
  else if (phase === "choose") say.placeholder = script.placeholderRoute;
  else say.placeholder = script.placeholderSay;
}

function render() {
  replies.replaceChildren();
  document.getElementById("progress").hidden = phase !== "intro";
  if (phase !== "intro") {
    document.getElementById("minimap").hidden = true;
    document.getElementById("photo").hidden = true;
  }
  tripHead();
  const working = phase === "looking" || phase === "finding";
  paintWho(working);
  if (placing) {
    drawMap(destination ? "quote" : "where");
  } else if (phase === "where") {
    drawMap("where");
    const row = document.createElement("div");
    row.className = "from-row";
    row.innerHTML = "<i></i><span>From </span><b></b>";
    row.querySelector("b").textContent = pickup ? pickup.name : "";
    const change = document.createElement("button");
    change.type = "button";
    change.textContent = script.change;
    change.addEventListener("click", function () { showSearch("start"); });
    row.appendChild(change);
    replies.appendChild(row);
    suggestions().forEach(function (place) {
      replies.appendChild(listRow(sentenceName(place), place.detail || "", function () {
        destination = { lat: place.lat, lng: place.lng, name: sentenceName(place), pin: place.name, picked: true };
        quoteBoth();
      }));
    });
  } else if (phase === "time") {
    drawMap("quote");
    chips(script.timeChips, function (label) { answerTime(label, false); });
  } else if (phase === "mood") {
    drawMap("quote");
    chips(script.moodChips, function (label) { answerMood(label, false); });
  } else if (phase === "talk") {
    drawMap("quote");
    chips(script.talkChips, function (label) { answerTalk(label, false); });
  } else if (phase === "looking" || phase === "finding") {
    drawMap(phase === "finding" ? "chosen" : "quote");
    notes((ride && ride.notes) || []);
    const refused = ride && ride.error === "The office is sorting out your ride.";
    if (ride && ride.canRetry && (ride.timedOut || refused || (ride.seconds || 0) >= 120)) {
      chips([script.tryAgain], function () { retryRide(); });
    }
  } else if (phase === "ask") {
    drawMap("quote");
    chips((ride && ride.replies) || [], function (label) { sendReply(label); });
  } else if (phase === "choose") {
    drawMap("choose");
    chooser();
  } else if (phase === "assigned" || phase === "accepted" || phase === "started" || phase === "done" || phase === "holding") {
    drawMap("chosen");
    if (phase !== "holding" && phase !== "done") driverCard();
    if (phase === "done") {
      mainButton(script.newRide, function () { fresh(); });
    }
  }
  remember();
  requestAnimationFrame(sizeSheet);
}

function chooser() {
  const card = document.createElement("div");
  card.className = "route-card";
  const options = (ride.options || []).slice().sort(function (a, b) {
    if (a.name === ride.recommend) return -1;
    if (b.name === ride.recommend) return 1;
    return 0;
  });
  options.forEach(function (item) {
    const row = document.createElement("div");
    row.className = "route-row" + (item.name === selected ? " on" : "");
    const scenic = item.via && item.via.length;
    const minutes = scenic
      ? (item.minutes + " min, " + (item.extraMinutes || 0) + " more")
      : (item.minutes + " min");
    row.innerHTML = '<button type="button" class="sample"></button><span class="route-copy"><span class="route-name"><b></b></span><small></small></span><b class="price"></b>';
    row.querySelector(".sample").classList.add(scenic ? "dots" : "dash");
    row.querySelector("b").textContent = item.name;
    row.querySelector("small").textContent = minutes;
    row.querySelector(".price").textContent = "$" + item.price;
    if (item.name === ride.recommend) {
      const pill = document.createElement("span");
      pill.className = "suggest";
      pill.textContent = "Grok suggests";
      row.querySelector(".route-name").appendChild(pill);
    }
    row.addEventListener("click", function (event) {
      selected = item.name;
      if (event.target.classList.contains("sample") && item.name === selected) replay(item.name);
      render();
    });
    card.appendChild(row);
  });
  replies.appendChild(card);
  if (selected) mainButton(fill(script.choose, { name: selected }), function () { book(selected); });
}

function carLine(driver) {
  let car = String((driver && driver.car) || "").replace(/^a /i, "");
  if (car) car = car.charAt(0).toUpperCase() + car.slice(1);
  const style = { Silence: script.driveSilence, "A little": script.driveLittle, "Talk to me": script.driveTalk }[driver && driver.talk] || "";
  return [car, style].filter(Boolean).join(", ");
}

function driverCard() {
  const driver = ride.driver || { name: ride.driverName || "" };
  const card = document.createElement("div");
  card.className = "driver-card";
  card.innerHTML = '<span class="avatar"></span><span class="driver-copy"><b></b><span></span></span><span class="when"><b></b><span>pickup</span></span>';
  card.querySelector(".avatar").textContent = (driver.name || "?").slice(0, 1);
  card.querySelector("b").textContent = driver.name || "";
  card.querySelector(".driver-copy span").textContent = carLine(driver);
  card.querySelector(".when b").textContent = ride.pickupTime || "";
  replies.appendChild(card);
  const meta = document.createElement("p");
  meta.className = "ride-meta";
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

function answerTime(label, typed) {
  quoteBody.saidTime = typed ? label : "";
  quoteBody.spareMinutes = typed ? null : (label === "None" ? 0 : parseInt(label, 10));
  setSentence(script.mood, "");
  phase = "mood";
  say.value = "";
  render();
}

function answerMood(label, typed) {
  quoteBody.mood = typed ? "" : label;
  quoteBody.saidMood = typed ? label : "";
  setSentence(script.talk, "");
  phase = "talk";
  say.value = "";
  render();
}

function answerTalk(label, typed) {
  quoteBody.talk = typed ? "" : label;
  quoteBody.saidTalk = typed ? label : "";
  setSentence(script.looking, "");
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
  setSentence(script.looking, "");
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
  if (window.LongMap) LongMap.stopTurn();
  await api("/api/rides/" + rideId + "/choose", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name }),
  });
  setSentence(script.booked, "");
  phase = "finding";
  viewChips("", "");
  render();
}

function fresh() {
  rideId = "";
  ride = null;
  destination = null;
  quoteBody = null;
  phase = "where";
  current = "";
  fact = "";
  results = [];
  startedIntro = false;
  drove = false;
  address();
  locate().then(function () {
    current = lost ? script.lost : fill(script.where, { place: pickup.name });
    render();
  });
}

function hold(ms) {
  return new Promise(function (resolve) {
    const timer = setTimeout(resolve, ms);
    skipIntro = function () { clearTimeout(timer); resolve(); };
  });
}

function introSheet(option, countLabel) {
  phase = "intro";
  document.getElementById("route-name").textContent = option.name || "";
  document.getElementById("route-price").textContent = option.price != null ? "$" + option.price : "";
  const scenic = option.via && option.via.length;
  fact = scenic
    ? fill(script.moreFact, { minutes: option.minutes, extra: option.extraMinutes || 0 })
    : "";
  current = option.pitch || option.name || "";
  document.getElementById("sentence").hidden = true;
  const pitch = document.createElement("p");
  pitch.className = "pitch";
  pitch.textContent = current;
  replies.replaceChildren(pitch);
  chips([script.take, script.next, script.seeAll], function (label) {
    if (label === script.take) book(option.name);
    else if (label === script.seeAll) { introToken += 1; finishIntro(); }
    else if (skipIntro) skipIntro();
  });
  viewChips(countLabel, "");
  requestAnimationFrame(sizeSheet);
}

function drawMini(path, at) {
  const svg = document.getElementById("minimap");
  svg.hidden = false;
  const pts = path || [];
  if (pts.length < 2) { svg.hidden = true; return; }
  let minLat = pts[0].lat, maxLat = pts[0].lat, minLng = pts[0].lng, maxLng = pts[0].lng;
  pts.forEach(function (point) {
    minLat = Math.min(minLat, point.lat); maxLat = Math.max(maxLat, point.lat);
    minLng = Math.min(minLng, point.lng); maxLng = Math.max(maxLng, point.lng);
  });
  const dx = maxLng - minLng || 0.001;
  const dy = maxLat - minLat || 0.001;
  const xy = pts.map(function (point) {
    return [(point.lng - minLng) / dx * 64 + 12, (maxLat - point.lat) / dy * 64 + 12];
  });
  const d = xy.map(function (pair, index) { return (index ? "L" : "M") + pair[0].toFixed(1) + " " + pair[1].toFixed(1); }).join(" ");
  const dot = xy[Math.min(xy.length - 1, at || 0)];
  svg.innerHTML = '<path d="' + d + '" fill="none" stroke="#1f6f62" stroke-width="3" stroke-linecap="round"/><circle cx="' + dot[0].toFixed(1) + '" cy="' + dot[1].toFixed(1) + '" r="4" fill="#1f6f62"/>';
}

async function showPhoto(place) {
  const img = document.getElementById("photo");
  document.getElementById("pano").hidden = true;
  document.getElementById("gmap").hidden = true;
  if (place && place.photo) {
    img.hidden = false;
    img.src = place.photo;
    img.alt = place.name || "";
    img.classList.toggle("drift", !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    viewChips(document.getElementById("view-chip").textContent, place.name);
    return true;
  }
  img.hidden = true;
  return false;
}

async function playIntro(onlyName) {
  const token = ++introToken;
  startedIntro = true;
  phase = "intro";
  if (window.LongMap && LongMap.road) LongMap.road();
  if (!onlyName && ride.remembered) {
    phase = "looking";
    setSentence(ride.remembered, "");
    render();
    await hold(3000);
    if (token !== introToken) return;
  }
  const list = onlyName ? [optionNamed(onlyName)].filter(Boolean) : scenicOptions();
  const count = scenicOptions().length + (directOption() ? 1 : 0);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (let index = 0; index < list.length; index += 1) {
    if (token !== introToken) return;
    const option = list[index];
    const places = (option.via || []).map(spot).filter(Boolean);
    introSheet(option, "Route " + (index + 1) + " of " + count);
    const path = option.path || [];
    document.getElementById("progress").hidden = false;
    document.getElementById("progress").style.width = "8%";
    if (mapsOn && path.length > 1) {
      await LongMap.driveRoute({
        path: path,
        places: places,
        pickup: ride.pickupPoint,
        destination: ride.destinationPoint,
        pickupName: shortFor(ride.pickupName),
        destinationName: shortFor(ride.destination),
        hybrid: true,
        ms: reduced ? 0 : 4000,
      });
    } else drawMap("chosen");
    if (token !== introToken) return;
    if (!reduced) {
      for (let placeIndex = 0; placeIndex < places.length; placeIndex += 1) {
        const place = places[placeIndex];
        viewChips("Route " + (index + 1) + " of " + count, place.name);
        document.getElementById("progress").style.width = (20 + 70 * ((placeIndex + 0.2) / Math.max(1, places.length))) + "%";
        let droveStreet = false;
        if (mapsOn) {
          try {
            droveStreet = await LongMap.driveStreet({ path: path, places: [place] });
          } catch (error) {
            droveStreet = false;
          }
        }
        if (!droveStreet) {
          const shown = await showPhoto(place);
          if (shown) {
            drawMini(path, Math.round((path.length - 1) * (placeIndex + 1) / (places.length + 1)));
            await hold(6000);
          }
        } else {
          drawMini(path, Math.round(path.length * 0.7));
        }
        if (token !== introToken) return;
      }
    }
    document.getElementById("minimap").hidden = true;
    document.getElementById("photo").hidden = true;
    document.getElementById("progress").style.width = "100%";
  }
  if (token !== introToken) return;
  if (!onlyName) {
    const straight = directOption();
    const minutes = straight ? straight.minutes : (ride.directMinutes || "");
    phase = "intro";
    document.getElementById("route-name").textContent = straight ? straight.name : "";
    document.getElementById("route-price").textContent = "";
    document.getElementById("sentence").hidden = false;
    setSentence(fill(script.straight, { minutes: minutes }), "");
    render();
    viewChips("", "");
    if (mapsOn && LongMap.road) LongMap.road();
    if (straight && straight.path) {
      await LongMap.driveRoute({
        path: straight.path,
        pickup: ride.pickupPoint,
        destination: ride.destinationPoint,
        pickupName: shortFor(ride.pickupName),
        destinationName: shortFor(ride.destination),
        hybrid: false,
        ms: 3000,
      });
    }
    await hold(reduced ? 3000 : 0);
  }
  if (token !== introToken) return;
  finishIntro();
}

function finishIntro() {
  phase = "choose";
  selected = selected || ride.recommend || (directOption() && directOption().name) || "";
  setSentence(ride.reason || ride.riderLine || "", checkedLine(ride.checked));
  document.getElementById("progress").hidden = true;
  document.getElementById("minimap").hidden = true;
  if (window.LongMap) LongMap.stopTurn();
  if (mapsOn && LongMap.road) LongMap.road();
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
    current = ride.question || "";
    fact = "";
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
  } else if (status === "accepted" && phase !== "accepted") {
    phase = "accepted";
    current = fill(script.accepted, { driver: ride.driverName });
    render();
  } else if (status === "started") {
    if (phase !== "started") {
      phase = "started";
      current = fill(script.started, { route: ride.chosen });
      render();
    }
    const chosen = optionNamed(ride.chosen);
    if (!drove && chosen && chosen.path && mapsOn) {
      drove = true;
      LongMap.driveRoute({
        path: chosen.path,
        pickup: ride.pickupPoint,
        destination: ride.destinationPoint,
        pickupName: shortFor(ride.pickupName),
        destinationName: shortFor(ride.destination),
        hybrid: false,
        ms: 40000,
      });
    }
  } else if (status === "completed" && phase !== "done") {
    phase = "done";
    const chosen = optionNamed(ride.chosen) || {};
    setSentence(fill(script.arrived, { price: ride.price }), fill(script.arrivedFact, { route: ride.chosen || "", minutes: chosen.minutes || ride.scenicMinutes || "" }));
    render();
  } else if (phase === "looking" || phase === "finding") {
    const late = status === "planning" || status === "asking" ? 120 : 90;
    const limit = status === "planning" || status === "asking" ? 60 : 45;
    const refused = ride.error === "The office is sorting out your ride.";
    if ((ride.seconds || 0) >= late || refused) {
      current = script.silent;
      fact = "";
    } else if ((ride.seconds || 0) >= limit) fact = script.slow;
    render();
  }
}

function onSend(event) {
  event.preventDefault();
  const text = say.value.trim();
  if (!text) return;
  if (phase === "time") answerTime(text, true);
  else if (phase === "mood") answerMood(text, true);
  else if (phase === "talk") answerTalk(text, true);
  else if (phase === "ask") sendReply(text);
  else if (phase === "choose") {
    const found = (ride.options || []).find(function (item) { return item.name.toLowerCase() === text.toLowerCase(); });
    if (found) { selected = found.name; say.value = ""; render(); }
  }
}

async function useMyLocation() {
  const point = await readPosition();
  if (!point || !inBox(point)) { fact = script.outside; closeSearch(); return; }
  const near = await api("/api/places/near?lat=" + point.lat + "&lng=" + point.lng).catch(function () { return {}; });
  pickup = { lat: point.lat, lng: point.lng, name: near.name || "a pinned place", pin: shortFor(near.name || "") };
  lost = false;
  if (destination) await quoteBoth();
  else closeSearch();
}

function readPosition() {
  return new Promise(function (resolve) {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      function (pos) { resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }); },
      function () { resolve(null); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

async function locate() {
  if (demoAt === "ross" || demoAt === "union") {
    const demo = (config.demoPickups || []).find(function (item) { return item.id === demoAt; });
    pickup = demo || { lat: 42.27274, lng: -83.73754, name: "Ross" };
    pickup.name = demoAt === "ross" ? "Ross School of Business" : "the Michigan Union";
    pickup.pin = demoAt === "ross" ? "Ross" : "Union";
    lost = false;
    return;
  }
  const point = await readPosition();
  if (!inBox(point)) {
    lost = true;
    const ross = (config.demoPickups || []).find(function (item) { return item.id === "ross"; }) || { lat: 42.27274, lng: -83.73754 };
    pickup = { lat: ross.lat, lng: ross.lng, name: "Ross School of Business", pin: "Ross" };
    return;
  }
  const near = await api("/api/places/near?lat=" + point.lat + "&lng=" + point.lng);
  pickup = { lat: point.lat, lng: point.lng, name: near.name || "a pinned place", pin: shortFor(near.name || "") };
  lost = false;
}

async function onMap(lat, lng) {
  if (!placing && phase !== "where") return;
  const point = { lat: lat, lng: lng };
  if (!inBox(point)) { fact = script.outside; render(); return; }
  const near = await api("/api/places/near?lat=" + lat + "&lng=" + lng).catch(function () { return {}; });
  const named = { lat: lat, lng: lng, name: near.name || "a pinned place", pin: shortFor(near.name || "a pinned place") };
  if (placing === "start" || (!placing && !pickup)) pickup = named;
  else destination = named;
  placing = "";
  fact = "";
  if (pickup && destination && !rideId) await quoteBoth();
  else {
    current = lost && !destination ? script.lost : fill(script.where, { place: pickup.name });
    render();
  }
}

function phaseFromRide() {
  const status = ride.status;
  if (status === "planning") { phase = "looking"; current = script.looking; }
  else if (status === "asking") { phase = "ask"; current = ride.question || ""; }
  else if (status === "choosing") { phase = "choose"; startedIntro = true; selected = ride.recommend || ""; current = ride.reason || ride.riderLine || ""; fact = checkedLine(ride.checked); }
  else if (status === "boarded" || status === "dispatching") { phase = "finding"; current = script.booked; }
  else if (status === "holding") { phase = "holding"; current = ride.riderLine || ""; fact = script.holdingFact; }
  else if (status === "assigned") { phase = "assigned"; current = ride.riderLine || ""; }
  else if (status === "accepted") { phase = "accepted"; current = fill(script.accepted, { driver: ride.driverName }); }
  else if (status === "started") { phase = "started"; current = fill(script.started, { route: ride.chosen }); }
  else if (status === "completed") {
    phase = "done";
    const chosen = optionNamed(ride.chosen) || {};
    setSentence(fill(script.arrived, { price: ride.price }), fill(script.arrivedFact, { route: ride.chosen || "", minutes: chosen.minutes || "" }));
  }
}

async function boot() {
  const framed = params.get("frame");
  if (framed) document.getElementById("shell").classList.add("frame");
  script = await api("/bot/script.json");
  config = await api("/api/config");
  document.getElementById("search-title").textContent = script.planTitle;
  if (!config.googleMapsKey) mapsOn = false;
  else mapsOn = await LongMap.load(config.googleMapsKey);
  LongMap.listen(onMap);
  if (rideId) {
    ride = await api("/api/rides/" + rideId);
    pickup = ride.pickupPoint || { name: ride.pickupName };
    if (pickup) { pickup.name = ride.pickupName || pickup.name; pickup.pin = shortFor(pickup.name); }
    destination = ride.destinationPoint || null;
    if (destination) { destination.name = ride.destination; destination.pin = shortFor(ride.destination); }
    quoteBody = { path: ride.directPath, minutes: ride.directMinutes };
    if (!restore(rideId)) phaseFromRide();
    render();
    if (ride.status === "choosing" && phase === "intro") playIntro(false);
    poll();
  } else {
    await locate();
    current = lost ? script.lost : fill(script.where, { place: pickup.name });
    render();
  }
  setInterval(poll, 1000);
}

document.getElementById("answer").addEventListener("submit", onSend);
say.addEventListener("keydown", function (event) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  onSend(event);
});
say.addEventListener("focus", function () {
  if (!rideId && phase === "where") showSearch("dest");
});
say.addEventListener("input", function () {
  if (!rideId && phase === "where") {
    showSearch("dest");
    destSay.value = say.value;
    searchNow();
  } else if (phase === "choose" && say.value.trim()) {
    const found = (ride.options || []).find(function (item) { return item.name.toLowerCase() === say.value.trim().toLowerCase(); });
    if (found && found.name !== selected) { selected = found.name; render(); }
  }
});
document.getElementById("trip").addEventListener("click", function () {
  if (!rideId) showSearch(destination ? "dest" : "start");
});
document.getElementById("back").addEventListener("click", closeSearch);
document.getElementById("end-start").addEventListener("click", function () { editing = "start"; paintEnds(); startSay.focus(); searchNow(); });
document.getElementById("end-dest").addEventListener("click", function () { editing = "dest"; paintEnds(); destSay.focus(); searchNow(); });
startSay.addEventListener("input", function () { editing = "start"; paintEnds(); searchNow(); });
destSay.addEventListener("input", function () { editing = "dest"; paintEnds(); searchNow(); });
function searchEnter(event) {
  if (event.key !== "Enter") return;
  event.preventDefault();
  if (results[0]) pickEnd(results[0]);
}
startSay.addEventListener("keydown", searchEnter);
destSay.addEventListener("keydown", searchEnter);
document.getElementById("locate").addEventListener("click", function () {
  if (mapsOn && pickup && LongMap.draw) drawMap(destination ? "quote" : "where");
  if (!rideId && (phase === "where" || !destination)) useMyLocation();
});
boot();
