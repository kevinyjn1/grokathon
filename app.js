const params = new URLSearchParams(location.search);
const framed = params.get("frame") === "1";
if (framed) document.getElementById("shell").classList.add("frame");

const MOODS = ["Calm", "Glad", "Tired", "Restless", "Quiet"];
const SPARE = ["0", "10", "15", "20", "30"];
const TALKS = ["Silence", "A little", "Talk to me"];
const PHOTOS = [
  ["Nichols Arboretum", "photos/arboretum.jpg", "https://commons.wikimedia.org/wiki/File:Grassy_Area_Nichols_Arboretum_Ann_Arbor_Michigan.JPG"],
  ["Gallup Park", "photos/gallup.jpg", "https://commons.wikimedia.org/wiki/File:Huron_River_in_Gallup_Park,_Ann_Arbor,_Michigan.JPG"],
  ["Huron Parkway bridge", "photos/bridge.jpg", "https://commons.wikimedia.org/wiki/File:Huron_Parkway_Bridge_Ann_Arbor.JPG"],
];

let catalog = [];
let lines = {};
let ride = null;
let map = null;
let mapChoice = "";
let tickAt = 0;
let tickBase = 0;
let crewBase = "";

function selected(name) {
  const node = document.querySelector(`[data-choice="${name}"] [aria-pressed="true"]`);
  return node ? node.dataset.value : "";
}

function route() {
  return catalog.find((item) => item.id === selected("destination"));
}

function fill(parent, values, kind, current) {
  values.forEach((value) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = kind === "chips" ? "chip" : "";
    button.dataset.value = value;
    button.textContent = value;
    button.setAttribute("aria-pressed", value === current ? "true" : "false");
    parent.appendChild(button);
  });
  parent.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !parent.contains(button)) return;
    parent.querySelectorAll("button").forEach((item) => item.setAttribute("aria-pressed", item === button ? "true" : "false"));
    drawQuote();
  });
}

function drawQuote() {
  const item = route();
  const box = document.getElementById("quote");
  box.replaceChildren();
  if (!item) return;
  const spare = Number(selected("spare"));
  const fits = spare >= item.scenicExtraMinutes;
  const card = document.createElement("div");
  card.className = "card";
  const top = document.createElement("div");
  top.className = "drive-row";
  const pills = document.createElement("span");
  pills.className = "pills";
  const long = document.createElement("span");
  long.className = "pill long";
  long.textContent = "The long way";
  const fit = document.createElement("span");
  fit.className = fits ? "pill long" : "pill wait";
  fit.textContent = fits ? `Fits your ${spare} minutes` : `Needs ${item.scenicExtraMinutes} spare minutes`;
  pills.append(long, fit);
  const price = document.createElement("span");
  price.className = "t17";
  price.textContent = `${item.scenicMinutes} min for ${Desk.money(item.scenicPrice)}`;
  top.append(pills, price);
  const direct = document.createElement("div");
  direct.className = "drive-row";
  const directPill = document.createElement("span");
  directPill.className = "pill direct";
  directPill.textContent = "Direct";
  const directPrice = document.createElement("span");
  directPrice.className = "t17";
  directPrice.textContent = `${item.directMinutes} min for ${Desk.money(item.directPrice)}`;
  direct.append(directPill, directPrice);
  card.append(top, Desk.strip(item.stops, "scenic"), direct, Desk.strip(["Ross", item.label], ""));
  box.appendChild(card);
}

function setText(id, value) {
  const node = document.getElementById(id);
  const next = Desk.clean(value);
  if (node.textContent !== next) node.textContent = next;
}

function show(id, on) {
  document.getElementById(id).hidden = !on;
}

function remember(id) {
  const url = new URL(location.href);
  if (id) url.searchParams.set("ride", id);
  else url.searchParams.delete("ride");
  if (framed) url.searchParams.set("frame", "1");
  history.replaceState(null, "", url);
  if (window.parent !== window && id) {
    window.parent.postMessage({ type: "longway", rideId: id }, location.origin);
  }
}

function waiting(item) {
  return item && (item.status === "booking" || item.status === "dispatching" || item.status === "boarded");
}

function liveSeconds() {
  if (!ride || !waiting(ride)) return ride ? ride.seconds : 0;
  return tickBase + Math.floor((Date.now() - tickAt) / 1000);
}

function stepIndex(item) {
  if (!item) return -1;
  if (item.status === "completed") return 4;
  if (item.status === "started") return 3;
  if (item.status === "assigned" || item.status === "accepted") return 2;
  if (item.routeChoice || item.status === "holding") return 1;
  return 0;
}

function paintSteps(item) {
  const index = stepIndex(item);
  const pulse = waiting(item) || (item && item.status === "holding");
  document.querySelectorAll("#steps li").forEach((node, place) => {
    node.classList.toggle("done", place < index);
    node.classList.toggle("now", place === index && item.status !== "completed");
    if (place === index && item.status === "completed") node.classList.add("done");
    if (!(place === index && pulse)) node.style.animation = "";
  });
}

function titleFor(item) {
  if (item.status === "booking") return "Grok is choosing your drive";
  if (item.status === "boarded" || item.status === "dispatching") return "Grok is finding your driver";
  if (item.status === "holding") return "Waiting for a driver";
  if (item.status === "completed") return "You have arrived";
  if (item.pickupTime) return `Pickup at ${item.pickupTime}`;
  return "Your ride";
}

function paintRide() {
  const item = ride;
  if (!item) return;
  setText("ride-title", titleFor(item));
  const driverLine = item.driverName
    ? `${item.driverName} is your driver. You asked for ${Desk.clean(item.talk).toLowerCase()}.`
    : "";
  setText("ride-sub", item.status === "holding" ? "The drive is booked. The next free driver takes it." : driverLine);
  const seconds = liveSeconds();
  const slow = (item.error || "") === "Grok is taking longer than usual.";
  const late = item.timedOut || (item.error || "") === "Grok has not answered.";
  show("wait-line", waiting(item));
  show("wait-track", waiting(item));
  if (waiting(item)) {
    setText("wait-line", seconds > 90 ? Desk.age(seconds) : `${seconds} seconds so far`);
    const bar = document.getElementById("wait-bar");
    bar.classList.toggle("slow", !late && (slow || seconds >= 45));
    bar.classList.toggle("late", late);
    if (!slow && !late && seconds < 45) bar.style.width = `${Math.min(100, (seconds / 45) * 100)}%`;
  }
  const card = document.getElementById("ride-card");
  const choice = item.routeChoice;
  const signature = `${item.id}|${choice}|${item.destinationId}|${waiting(item)}`;
  if (card.dataset.signature !== signature) {
    card.dataset.signature = signature;
    card.replaceChildren();
    const geo = lines[item.destinationId] || {};
    if (choice) {
      const row = document.createElement("div");
      row.className = "drive-row";
      const pill = document.createElement("span");
      pill.className = choice === "scenic" ? "pill long" : "pill direct";
      pill.textContent = choice === "scenic" ? "The long way" : "Direct";
      const price = document.createElement("span");
      price.className = "t17";
      const mins = choice === "scenic" ? item.scenicMinutes : item.directMinutes;
      const fare = choice === "scenic" ? item.scenicPrice : item.directPrice;
      price.textContent = `${mins} min for ${Desk.money(item.price || fare)}`;
      row.append(pill, price);
      card.append(row, Desk.strip(choice === "scenic" ? geo.stops || [] : ["Ross", item.destination], choice === "scenic" ? "scenic" : ""));
    } else {
      const note = document.createElement("p");
      note.className = "t13 muted";
      note.textContent = "Both drives are on the map.";
      card.append(note, Desk.strip(geo.stops || [], "scenic"), Desk.strip(["Ross", item.destination], ""));
    }
  }
  const ask = `To ${item.destination}, with ${item.spareMinutes} spare minutes. You feel ${Desk.clean(item.mood).toLowerCase()} and asked for ${Desk.clean(item.talk).toLowerCase()}.`;
  const note = item.note ? ` ${item.note}` : "";
  setText("asked", waiting(item) || item.status === "holding" ? ask + note : "");
  const sentence = item.riderLine || "";
  show("rider-words", Boolean(sentence) && !waiting(item));
  setText("rider-line", sentence);
  const pass = document.getElementById("pass");
  const photos = document.getElementById("photos");
  const scenic = choice === "scenic";
  const stops = (lines[item.destinationId] || {}).stops || [];
  if (scenic && !waiting(item)) {
    pass.hidden = false;
    if (photos.dataset.signature !== stops.join("|")) {
      photos.dataset.signature = stops.join("|");
      photos.replaceChildren();
      PHOTOS.forEach(([name, src, href]) => {
        if (!stops.includes(name)) return;
        const link = document.createElement("a");
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener";
        const img = document.createElement("img");
        img.src = src;
        img.alt = name;
        const caption = document.createElement("span");
        caption.textContent = name;
        link.append(img, caption);
        photos.appendChild(link);
      });
      if (!photos.childElementCount) pass.hidden = true;
    }
  } else {
    pass.hidden = true;
  }
  const riderError = item.error && item.error !== sentence ? item.error : "";
  setText("ride-error", waiting(item) && (slow || late) ? item.error : riderError);
  const retry = document.getElementById("retry");
  const can = Boolean(item.canRetry && (item.status === "booking" || item.status === "boarded" || item.status === "dispatching"));
  retry.hidden = !can;
  document.getElementById("again").hidden = item.status !== "completed";
  paintSteps(item);
  paintMap(item);
}

function paintMap(item) {
  const geo = lines[item.destinationId];
  if (!geo) return;
  if (!map) map = Desk.mountMap(document.getElementById("map"));
  const choice = item.routeChoice || "";
  const signature = `${item.destinationId}|${choice}`;
  if (mapChoice === signature) {
    map.invalidateSize();
    return;
  }
  const animate = mapChoice !== "" && choice && choice !== mapChoice.split("|")[1];
  mapChoice = signature;
  Desk.updateMap(map, {
    scenic: geo.line,
    direct: geo.direct,
    choice: choice || null,
    dropName: item.destination,
    animate: Boolean(choice) && (animate || mapChoice.endsWith(`|${choice}`)),
  });
}

async function loadRide(id) {
  const response = await fetch(`/api/rides/${id}`);
  if (!response.ok) return;
  const next = await response.json();
  if (!ride || ride.status !== next.status) tickBase = next.seconds;
  else tickBase = next.seconds;
  tickAt = Date.now();
  ride = next;
  document.getElementById("form").hidden = true;
  document.getElementById("ride").hidden = false;
  remember(next.id);
  paintRide();
}

async function book(event) {
  event.preventDefault();
  const button = document.getElementById("book");
  const error = document.getElementById("form-error");
  error.textContent = "";
  button.disabled = true;
  button.classList.add("is-loading");
  try {
    const response = await fetch("/api/rides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mood: selected("mood"),
        destinationId: selected("destination"),
        talk: selected("talk"),
        note: document.getElementById("note").value,
        spareMinutes: Number(selected("spare")),
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "The booking did not go through.");
    ride = body;
    tickBase = body.seconds || 0;
    tickAt = Date.now();
    document.getElementById("form").hidden = true;
    document.getElementById("ride").hidden = false;
    remember(body.id);
    paintRide();
  } catch (err) {
    error.textContent = err.message || "The booking did not go through.";
  } finally {
    button.disabled = false;
    button.classList.remove("is-loading");
  }
}

async function retry() {
  if (!ride) return;
  const button = document.getElementById("retry");
  button.disabled = true;
  button.classList.add("is-loading");
  try {
    const intake = ride.status === "booking";
    const base = intake ? "" : crewBase;
    const url = intake ? `/api/rides/${ride.id}/retry` : `${base}/api/jobs/${ride.id}/retry`;
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Retry did not go through.");
    if (intake) {
      ride = body;
      tickAt = Date.now();
      tickBase = body.seconds || 0;
      paintRide();
    }
  } catch (err) {
    document.getElementById("ride-error").textContent = err.message || "Retry did not go through.";
  } finally {
    button.disabled = false;
    button.classList.remove("is-loading");
  }
}

function again() {
  ride = null;
  mapChoice = "";
  document.getElementById("ride").hidden = true;
  document.getElementById("form").hidden = false;
  document.getElementById("form-error").textContent = "";
  remember("");
}

async function boot() {
  setInterval(() => { document.getElementById("clock").textContent = Desk.clockNow(); }, 1000);
  document.getElementById("clock").textContent = Desk.clockNow();
  document.getElementById("form").addEventListener("submit", book);
  document.getElementById("retry").addEventListener("click", retry);
  document.getElementById("again").addEventListener("click", again);
  setInterval(() => { if (ride && waiting(ride)) paintRide(); }, 1000);
  const health = await fetch("/api/health").then((response) => response.json());
  crewBase = health.crew || "";
  const listed = await fetch("/api/catalog").then((response) => response.json());
  catalog = listed.routes || [];
  lines = await fetch("/route.json").then((response) => response.json());
  catalog.forEach((item) => { if (lines[item.id]) lines[item.id].stops = item.stops; });
  fill(document.getElementById("destinations"), catalog.map((item) => item.label), "chips", "Duderstadt");
  document.querySelectorAll("#destinations button").forEach((button) => {
    const item = catalog.find((routeItem) => routeItem.label === button.dataset.value);
    if (item) button.dataset.value = item.id;
    button.textContent = item ? item.label : button.dataset.value;
  });
  const dud = document.querySelector('#destinations button[data-value="duderstadt"]');
  if (dud) dud.setAttribute("aria-pressed", "true");
  fill(document.getElementById("spare"), SPARE, "seg", "15");
  fill(document.getElementById("mood"), MOODS, "chips", "Calm");
  fill(document.getElementById("talk"), TALKS, "seg", "Silence");
  drawQuote();
  const id = params.get("ride");
    if (id) {
    await loadRide(id);
  } else {
    const all = await fetch("/api/rides").then((response) => response.json());
    const open = (all.rides || []).filter((item) => item.status !== "completed");
    if (open.length) await loadRide(open[0].id);
  }
  setInterval(async () => {
    if (ride && document.getElementById("ride").hidden === false) await loadRide(ride.id);
  }, 2000);
}

boot();
