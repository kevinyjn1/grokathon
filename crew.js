const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
let routes = {};
let map = null;
let mapKey = "";
let selectedJob = null;
let selectedDriver = null;
let acting = false;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function clock() {
  document.getElementById("clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

async function loadRoutes() {
  const response = await fetch("/route.json");
  routes = await response.json();
}

function draw(job) {
  const route = routes[job.destinationId];
  const line = route && (job.routeChoice === "direct" ? route.direct : route.line);
  const holder = document.getElementById("map");
  if (!holder || !line) return;
  const key = `${job.id}|${job.routeChoice}`;
  if (map && mapKey === key) return;
  if (map) map.remove();
  map = L.map(holder, { scrollWheelZoom: false });
  L.tileLayer(TILES, { maxZoom: 19, attribution: "&copy; OpenStreetMap" }).addTo(map);
  const drawn = L.polyline(line, { color: "#1f6f62", weight: 5 }).addTo(map);
  map.fitBounds(drawn.getBounds(), { padding: [16, 16] });
  mapKey = key;
  setTimeout(() => map && map.invalidateSize(), 0);
}

function nextAction(status) {
  if (status === "assigned") return { id: "accept", label: "Accept" };
  if (status === "accepted") return { id: "start", label: "Start" };
  if (status === "started") return { id: "complete", label: "Complete" };
  return null;
}

function renderPhone(job, drivers) {
  const screen = document.getElementById("phone");
  const driver = selectedDriver || (job && job.driverName) || (drivers[0] && drivers[0].name);
  document.getElementById("who").textContent = driver || "Driver";
  if (!job || job.driverName !== driver || !job.routeChoice) {
    if (map) {
      map.remove();
      map = null;
      mapKey = "";
    }
    screen.replaceChildren();
    const waiting = el("div", "waiting");
    waiting.append(el("p", "step", job && job.driverName === driver ? job.step : "No job"));
    waiting.append(el("p", "seconds", job && job.driverName === driver ? `${job.seconds} seconds on this step` : "This phone is clear."));
    screen.append(waiting);
    return;
  }
  const action = nextAction(job.status);
  const stamp = `${job.id}|${job.status}|${job.step}`;
  if (screen.dataset.stamp === stamp && map) return;
  screen.dataset.stamp = stamp;
  if (map) {
    map.remove();
    map = null;
    mapKey = "";
  }
  screen.replaceChildren();
  const waiting = el("div", "waiting");
  waiting.append(el("p", "step", `${job.destination}`));
  waiting.append(el("p", "seconds", job.driverBrief || ""));
  waiting.append(el("p", "why", `${job.pickupTime || ""} ${job.dispatchReason || ""}`.trim()));
  screen.append(waiting);
  const holder = el("div", "map");
  holder.id = "map";
  screen.append(holder);
  if (action) {
    const button = el("button", "act", action.label);
    button.type = "button";
    button.disabled = acting;
    button.addEventListener("click", () => act(job.id, action.id));
    screen.append(button);
  }
  draw(job);
}

async function act(id, action) {
  acting = true;
  await fetch(`/api/jobs/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
  acting = false;
  refresh();
}

async function setShift(name, shift) {
  const body = shift === "busy" ? { shift, busyForMinutes: 30 } : { shift };
  await fetch(`/api/drivers/${encodeURIComponent(name)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  refresh();
}

function render(board) {
  const jobs = document.getElementById("jobs");
  const drivers = document.getElementById("drivers");
  jobs.replaceChildren();
  if (!board.jobs.length) jobs.append(el("p", "live", "No jobs yet."));
  board.jobs.forEach((job) => {
    const card = el("button", `card${job.id === selectedJob ? " is-on" : ""}`);
    card.type = "button";
    card.append(el("strong", "", job.destination));
    const choice = job.routeChoice ? `${job.routeChoice}, ${job.price == null ? "" : "$" + job.price}` : "Unassigned";
    card.append(el("span", "", `${job.step} · ${job.seconds}s · ${choice}`));
    if (job.driverName) card.append(el("span", "", job.driverName));
    card.addEventListener("click", () => {
      selectedJob = job.id;
      selectedDriver = job.driverName;
      refresh();
    });
    jobs.append(card);
  });
  drivers.replaceChildren();
  board.drivers.forEach((driver) => {
    const row = el("div", "driver");
    const shiftLabel = driver.shift === "busy" ? `busy until ${driver.busyUntil}` : driver.shift;
    const label = driver.activeJob ? `on a job, ${shiftLabel}` : shiftLabel;
    row.append(el("p", "", `${driver.name} · ${driver.talk} · ${label}`));
    ["free", "busy", "off"].forEach((shift) => {
      const button = el("button", `chip${driver.shift === shift ? " is-on" : ""}`, shift === "busy" ? "Busy 30 min" : shift[0].toUpperCase() + shift.slice(1));
      button.type = "button";
      button.addEventListener("click", () => setShift(driver.name, shift));
      row.append(button);
    });
    const phone = el("button", `chip${selectedDriver === driver.name ? " is-on" : ""}`, "Phone");
    phone.type = "button";
    phone.addEventListener("click", () => {
      selectedDriver = driver.name;
      refresh();
    });
    row.append(phone);
    drivers.append(row);
  });
  const job = board.jobs.find((item) => item.id === selectedJob) || board.jobs.find((item) => item.driverName) || null;
  renderPhone(job, board.drivers);
}

async function refresh() {
  const response = await fetch("/api/jobs");
  if (response.ok) render(await response.json());
}

clock();
setInterval(clock, 10000);
loadRoutes().then(refresh);
setInterval(refresh, 1000);
