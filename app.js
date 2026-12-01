const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

let routes = {};
let map = null;
let mapKey = "";
let pollToken = 0;
let composing = false;
let customerStamp = "";
let driverWait = "";
let acting = false;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function selected(name) {
  const chip = document.querySelector(`[data-choice="${name}"] .chip.is-on`);
  return chip ? chip.dataset.value : "";
}

function sentenceFor(route) {
  const middle = route.stops.slice(1, -1);
  const via = middle.length ? middle.join(", ") : route.label;
  const more = route.extraMinutes === 1 ? "1 minute" : `${route.extraMinutes} minutes`;
  return `The long way to ${route.label} leaves Ross and goes by ${via}. ${route.minutes} minutes, ${more} more than the direct drive.`;
}

function showSentence() {
  const route = routes[selected("destination")];
  const sentence = document.getElementById("sentence");
  sentence.textContent = route ? sentenceFor(route) : "Pick a drop-off.";
}

function fillDestinations() {
  const group = document.getElementById("destinations");
  Object.keys(routes).forEach((id) => {
    const chip = el("button", "chip", routes[id].label);
    chip.type = "button";
    chip.dataset.value = id;
    chip.setAttribute("aria-pressed", "false");
    if (id === "duderstadt") {
      chip.classList.add("is-on");
      chip.setAttribute("aria-pressed", "true");
    }
    group.append(chip);
  });
  showSentence();
}

document.querySelectorAll(".choices").forEach((group) => {
  group.addEventListener("click", (event) => {
    const chip = event.target.closest(".chip");
    if (!chip || !group.contains(chip)) return;
    group.querySelectorAll(".chip").forEach((item) => {
      item.classList.remove("is-on");
      item.setAttribute("aria-pressed", "false");
    });
    chip.classList.add("is-on");
    chip.setAttribute("aria-pressed", "true");
    if (group.dataset.choice === "destination") showSentence();
  });
});

function clearMap() {
  if (map) {
    map.remove();
    map = null;
  }
  mapKey = "";
}

function drawMap(ride) {
  const route = routes[ride.routeId];
  const line = route && (ride.rideType === "direct" ? route.direct : route.line);
  const holder = document.getElementById("driver-map");
  if (!holder || !line || line.length < 2) {
    if (holder) holder.replaceChildren(el("p", "problem", "That spot has no line in route.json."));
    return;
  }
  map = L.map(holder, { scrollWheelZoom: false });
  L.tileLayer(TILES, {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap",
  }).addTo(map);
  const drawn = L.polyline(line, { color: "#1f6f62", weight: 5 }).addTo(map);
  L.circleMarker(line[0], {
    radius: 6, color: "#143f38", fillColor: "#f4f8f6", fillOpacity: 1, weight: 2,
  }).addTo(map);
  L.circleMarker(line[line.length - 1], {
    radius: 6, color: "#143f38", fillColor: "#1f6f62", fillOpacity: 1, weight: 2,
  }).addTo(map);
  map.fitBounds(drawn.getBounds(), { padding: [16, 16] });
  setTimeout(() => map && map.invalidateSize(), 0);
}

function nextAction(status) {
  if (status === "dispatched") return { id: "accept", label: "Accept" };
  if (status === "accepted") return { id: "start", label: "Start" };
  if (status === "started") return { id: "complete", label: "Complete" };
  return null;
}

function renderDriver(ride) {
  const screen = document.getElementById("driver-screen");
  const waiting = !ride || ride.status === "booking" || ride.status === "filed";
  if (!ride || waiting || ride.status === "error" || !ride.routeId) {
    const stamp = ride ? `wait|${ride.id}|${ride.status}|${ride.error || ""}` : "empty";
    if (stamp === driverWait && !map) return;
    driverWait = stamp;
    clearMap();
    screen.replaceChildren();
    if (!ride) screen.append(el("p", "idle", "No job yet."));
    else if (ride.status === "error") screen.append(el("p", "problem", ride.error || "Grok did not start."));
    else screen.append(el("p", "wait", "Grok is booking this"));
    return;
  }
  driverWait = "";
  const key = `${ride.id}:${ride.routeId}:${ride.rideType}`;
  if (key !== mapKey) {
    clearMap();
    screen.replaceChildren();
    screen.append(el("p", "where", ""));
    screen.append(el("p", "brief", ""));
    if (ride.rideType === "direct") {
      screen.append(el("p", "urgent", "Direct drive. No scenic loop."));
    }
    screen.append(el("div", "map"));
    screen.querySelector(".map").id = "driver-map";
    screen.append(el("p", "meta", ""));
    const button = el("button", "act", "");
    button.type = "button";
    screen.append(button);
    drawMap(ride);
    mapKey = key;
  }
  const route = routes[ride.routeId];
  const minutes = route ? (ride.rideType === "direct" ? route.directMinutes : route.minutes) : "";
  screen.querySelector(".where").textContent = route
    ? `${route.label}, ${minutes} minutes`
    : ride.routeId;
  screen.querySelector(".brief").textContent = ride.brief || "No brief yet.";
  const who = ride.driverName || "Maya";
  const when = ride.pickupTime ? ` Pickup at ${ride.pickupTime}.` : "";
  const done = ride.status === "completed" ? " Ride complete." : "";
  screen.querySelector(".meta").textContent = `${who} has this job.${when}${done}`;
  const button = screen.querySelector(".act");
  const action = nextAction(ride.status);
  if (!action) {
    button.hidden = true;
    return;
  }
  button.hidden = false;
  button.textContent = action.label;
  button.dataset.action = action.id;
  button.disabled = acting;
}

function renderCustomer(ride) {
  if (composing && ride) return;
  const form = document.getElementById("book-form");
  const job = document.getElementById("customer-job");
  const stamp = ride
    ? [ride.id, ride.status, ride.brief, ride.pickupTime, ride.rideType, ride.routeId, ride.error].join("|")
    : "";
  if (stamp === customerStamp) return;
  customerStamp = stamp;
  if (!ride) {
    form.hidden = false;
    job.hidden = true;
    job.replaceChildren();
    return;
  }
  form.hidden = true;
  job.hidden = false;
  job.replaceChildren();
  if (ride.status === "error") {
    job.append(el("p", "problem", ride.error || "Grok did not start."));
  } else if (ride.status === "booking" || (ride.status === "filed" && !ride.brief)) {
    job.append(el("p", "wait", "Grok is booking this"));
  } else {
    job.append(el("p", "brief", ride.brief || "Grok is booking this"));
    const route = routes[ride.routeId] || routes[ride.destinationId];
    const label = route ? route.label : ride.destination;
    job.append(el("p", "where", `To ${label}, $${ride.fare}`));
    if (ride.rideType === "direct") {
      job.append(el("p", "urgent", "Direct drive. No scenic loop."));
    }
    if (ride.pickupTime) job.append(el("p", "meta", `Pickup at ${ride.pickupTime}.`));
    if (ride.status === "accepted") job.append(el("p", "meta", "Maya accepted."));
    if (ride.status === "started") job.append(el("p", "meta", "Maya is on the way."));
    if (ride.status === "completed") job.append(el("p", "meta", "Ride complete."));
  }
  const again = el("button", "act", "Book another");
  again.type = "button";
  again.addEventListener("click", () => {
    composing = true;
    document.getElementById("talk-box").value = "";
    renderCustomer(null);
  });
  job.append(again);
}

function watch(id) {
  const token = ++pollToken;
  async function tick() {
    if (token !== pollToken) return;
    try {
      const response = await fetch(`/api/rides/${id}`);
      if (!response.ok) return;
      const ride = await response.json();
      if (token !== pollToken) return;
      renderCustomer(ride);
      renderDriver(ride);
      if (ride.status !== "completed" && ride.status !== "error") {
        setTimeout(tick, 1000);
      }
    } catch (_err) {
      if (token === pollToken) setTimeout(tick, 1500);
    }
  }
  tick();
}

document.getElementById("driver-screen").addEventListener("click", async (event) => {
  const button = event.target.closest(".act");
  if (!button || !button.dataset.action) return;
  const rideId = mapKey.split(":")[0];
  if (!rideId) return;
  acting = true;
  button.disabled = true;
  const response = await fetch(`/api/rides/${rideId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: button.dataset.action }),
  });
  const ride = await response.json();
  acting = false;
  if (response.ok) renderDriver(ride);
  else button.disabled = false;
});

document.getElementById("book-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const error = document.getElementById("form-error");
  error.textContent = "";
  const typed = document.getElementById("talk-box").value.trim();
  const payload = {
    mood: selected("mood"),
    destinationId: selected("destination"),
    extraMinutes: Number(selected("extra")),
    talk: typed || selected("talk"),
  };
  const button = event.target.querySelector(".act");
  button.disabled = true;
  try {
    const response = await fetch("/api/rides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const ride = await response.json();
    if (!response.ok) {
      error.textContent = ride.error || "Could not book the ride.";
      return;
    }
    composing = false;
    customerStamp = "";
    renderCustomer(ride);
    renderDriver(ride);
    watch(ride.id);
  } catch (_err) {
    error.textContent = "The desk did not answer.";
  } finally {
    button.disabled = false;
  }
});

renderDriver(null);

fetch("route.json")
  .then((response) => response.json())
  .then((data) => {
    routes = data;
    fillDestinations();
  })
  .catch(() => {
    document.getElementById("sentence").textContent = "The routes did not load.";
  });
