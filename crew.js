const params = new URLSearchParams(location.search);
const framed = params.get("frame") === "1";
if (framed) document.getElementById("shell").classList.add("frame", "crew");

let lines = {};
let jobs = [];
let drivers = [];
let selected = params.get("driver") || "";
let map = null;
let mapKey = "";
let tickAt = 0;
let tickBase = 0;
let shownId = "";
let customerBase = "";

function text(id, value) {
  const node = document.getElementById(id);
  const next = Desk.clean(value);
  if (node.textContent !== next) node.textContent = next;
}

function remember() {
  const url = new URL(location.href);
  if (selected) url.searchParams.set("driver", selected);
  else url.searchParams.delete("driver");
  if (framed) url.searchParams.set("frame", "1");
  history.replaceState(null, "", url);
}

function openJob(driver) {
  return jobs.find((job) => job.driverName === driver && ["assigned", "accepted", "started"].includes(job.status));
}

function newestAssigned() {
  return jobs.find((job) => ["assigned", "accepted", "started"].includes(job.status) && job.driverName);
}

function rowClass(job) {
  if (job.status === "completed") return "is-done";
  if (job.urgent) return "is-urgent";
  if (["booking", "boarded", "dispatching", "holding"].includes(job.status)) return "is-wait";
  return "";
}

function pillsFor(job) {
  const bits = [];
  if (job.routeChoice === "scenic") bits.push(["long", "The long way"]);
  if (job.routeChoice === "direct") bits.push(["direct", "Direct"]);
  if (job.urgent) bits.push(["urgent", "Urgent"]);
  if (job.status === "holding") bits.push(["wait", "Waiting for a driver"]);
  else if (job.status === "booking" || job.status === "dispatching" || job.status === "boarded") bits.push(["wait", "Grok is choosing"]);
  else if (["assigned", "accepted", "started"].includes(job.status)) bits.push(["assigned", "Assigned"]);
  return bits;
}

function lineFor(job) {
  if (job.driverName && job.pickupTime) return `${job.driverName}, pickup ${job.pickupTime}`;
  if (job.status === "holding") return "Waiting for a driver";
  if (job.error === "Grok is taking longer than usual." || job.error === "Grok has not answered.") return job.error;
  if (job.crewError) return job.crewError;
  if (job.status === "booking") return "Grok is choosing the drive";
  return "Grok is choosing a driver";
}

function syncJobs() {
  const box = document.getElementById("jobs");
  const open = jobs.filter((job) => job.status !== "completed");
  const finished = jobs.filter((job) => job.status === "completed");
  text("job-count", `${open.length} tonight`);
  const keep = new Set();
  open.forEach((job) => {
    keep.add(job.id);
    let row = box.querySelector(`[data-id="${job.id}"]`);
    const fresh = !row;
    if (!row) {
      row = document.createElement("div");
      row.className = "job is-new";
      row.dataset.id = job.id;
      row.innerHTML = '<i class="bar"></i><span class="job-main"><span class="row-top"><span class="t17" data-name></span><span class="t17" data-price></span></span><span class="pills" data-pills></span><span class="t13 muted" data-line></span><button class="btn" type="button" data-retry hidden>Retry</button></span>';
      box.appendChild(row);
    }
    row.className = `job ${rowClass(job)} ${job.driverName === selected ? "is-on" : ""} ${fresh ? "is-new" : ""}`;
    row.querySelector("[data-name]").textContent = job.destination;
    const price = job.price || (job.routeChoice === "direct" ? job.directPrice : job.scenicPrice);
    row.querySelector("[data-price]").textContent = job.routeChoice ? Desk.money(price) : "";
    const pills = row.querySelector("[data-pills]");
    const signature = pillsFor(job).map((item) => item[1]).join("|");
    if (pills.dataset.signature !== signature) {
      pills.dataset.signature = signature;
      pills.replaceChildren();
      pillsFor(job).forEach(([kind, label]) => {
        const pill = document.createElement("span");
        pill.className = `pill ${kind}`;
        if (kind === "wait") {
          const dot = document.createElement("i");
          dot.className = "pulse-dot";
          pill.appendChild(dot);
        }
        pill.append(document.createTextNode(label));
        pills.appendChild(pill);
      });
    }
    row.querySelector("[data-line]").textContent = lineFor(job);
    const retry = row.querySelector("[data-retry]");
    const can = job.canRetry && (job.status === "booking" || job.status === "boarded" || job.status === "dispatching");
    retry.hidden = !can;
    retry.disabled = false;
    retry.dataset.status = job.status;
  });
  let done = box.querySelector('[data-id="finished"]');
  if (finished.length) {
    keep.add("finished");
    if (!done) {
      done = document.createElement("div");
      done.className = "job is-done";
      done.dataset.id = "finished";
      done.innerHTML = '<i class="bar"></i><span class="job-main"><span class="t17">Finished tonight</span><span class="t13 muted" data-count></span></span>';
      box.appendChild(done);
    }
    done.querySelector("[data-count]").textContent = finished.length === 1 ? "1 ride" : `${finished.length} rides`;
  }
  box.querySelectorAll(".job").forEach((row) => {
    if (!keep.has(row.dataset.id)) row.remove();
  });
  const order = open.map((job) => job.id).concat(finished.length ? ["finished"] : []);
  order.forEach((id) => {
    const row = box.querySelector(`[data-id="${id}"]`);
    if (row) box.appendChild(row);
  });
}

function syncDrivers() {
  const box = document.getElementById("drivers");
  const order = ["Maya", "Jonah", "Priya"];
  drivers.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  drivers.forEach((driver) => {
    let row = box.querySelector(`[data-name="${driver.name}"]`);
    if (!row) {
      row = document.createElement("div");
      row.className = "driver";
      row.dataset.name = driver.name;
      row.innerHTML = '<button type="button" class="avatar" data-pick></button><div><button type="button" class="t17" data-pick data-label></button><div class="t12 muted" data-detail></div></div><div class="seg small" data-shift><button type="button" data-value="free">Free</button><button type="button" data-value="busy">Busy 30</button><button type="button" data-value="off">Off</button></div>';
      box.appendChild(row);
    }
    row.classList.toggle("is-on", driver.name === selected);
    row.querySelector(".avatar").textContent = driver.name.slice(0, 1);
    row.querySelector("[data-label]").textContent = driver.name;
    const own = openJob(driver.name);
    let detail = `${driver.talk}. `;
    if (own) detail += `Driving to ${own.destination}`;
    else if (driver.shift === "off") detail += "Off shift";
    else if (driver.shift === "busy") detail += driver.busyUntil ? `Busy until ${driver.busyUntil}` : "Busy";
    else detail += `Free, ${driver.minutesAway} min away`;
    row.querySelector("[data-detail]").textContent = detail;
    row.querySelectorAll("[data-shift] button").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.value === driver.shift ? "true" : "false");
    });
  });
}

function shownJob() {
  const open = openJob(selected);
  if (open) return open;
  return jobs.find((job) => job.driverName === selected && job.status === "completed") || null;
}

function paintPhone() {
  const job = shownJob();
  const screen = document.getElementById("dscreen");
  const driver = drivers.find((item) => item.name === selected);
  text("downer", driver ? `${driver.name}, driver` : "Driver");
  screen.classList.toggle("is-empty", !job);
  if (!job && !map && lines.duderstadt) {
    map = Desk.mountMap(document.getElementById("dmap"));
    Desk.updateMap(map, { scenic: lines.duderstadt.line, direct: lines.duderstadt.direct, choice: null, dropName: "Duderstadt" });
  }
  const button = document.getElementById("dact");
  if (!job) {
    text("dtitle", "No job on your phone");
    text("dmins", "");
    text("dtime", "");
    text("dsub", "A job shows up here when Grok assigns you.");
    document.getElementById("dstrip").replaceChildren();
    document.getElementById("dwords").hidden = true;
    text("dmark", "");
    text("derror", "");
    button.hidden = true;
    document.getElementById("ddone").hidden = true;
    if (map) map.invalidateSize();
    return;
  }
  document.getElementById("dwords").hidden = !job.driverBrief;
  text("dbrief", job.driverBrief || "");
  const scenic = job.routeChoice === "scenic";
  text("dtitle", `${job.destination}, ${scenic ? "the long way" : "the direct drive"}`);
  text("dmins", scenic ? `${job.scenicMinutes} min` : `${job.directMinutes} min`);
  text("dtime", job.pickupTime || "");
  text("dsub", job.pickupTime ? "pickup at Ross" : "");
  const strip = document.getElementById("dstrip");
  const geo = lines[job.destinationId] || {};
  const signature = `${job.id}|${job.routeChoice}`;
  if (strip.dataset.signature !== signature) {
    strip.dataset.signature = signature;
    strip.replaceChildren(Desk.strip(scenic ? geo.stops || [] : ["Ross", job.destination], scenic ? "scenic" : ""));
  }
  const late = job.error === "Grok has not answered." || job.error === "Grok is taking longer than usual.";
  text("dmark", late ? job.error : (job.crewError || ""));
  const actions = { assigned: ["accept", "Accept the job"], accepted: ["start", "Start the ride"], started: ["complete", "Complete the ride"] };
  const action = actions[job.status];
  button.hidden = !action;
  document.getElementById("ddone").hidden = job.status !== "completed";
  if (action && button.dataset.action !== action[0]) {
    button.dataset.action = action[0];
    button.textContent = action[1];
  }
  paintDriverMap(job);
}

function paintDriverMap(job) {
  const geo = lines[job.destinationId];
  if (!geo) return;
  if (!map) map = Desk.mountMap(document.getElementById("dmap"));
  const key = `${job.id}|${job.routeChoice || "both"}`;
  if (mapKey === key) {
    map.invalidateSize();
    return;
  }
  const previous = mapKey;
  mapKey = key;
  Desk.updateMap(map, {
    scenic: geo.line,
    direct: geo.direct,
    choice: job.routeChoice || null,
    dropName: job.destination,
    animate: Boolean(job.routeChoice) && previous && !previous.endsWith(job.routeChoice),
  });
}

async function refresh() {
  const response = await fetch("/api/jobs");
  if (!response.ok) return;
  const body = await response.json();
  jobs = body.jobs || [];
  drivers = body.drivers || [];
  const order = ["Maya", "Jonah", "Priya"];
  drivers.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  if (!selected || !drivers.some((driver) => driver.name === selected)) {
    const assigned = newestAssigned();
    selected = assigned ? assigned.driverName : (drivers[0] ? drivers[0].name : "");
  }
  remember();
  syncJobs();
  syncDrivers();
  const current = shownJob();
  if (!current || current.id !== shownId || (current && waitingBoard(current))) {
    shownId = current ? current.id : "";
    tickBase = current ? current.seconds : 0;
    tickAt = Date.now();
  }
  paintPhone();
}

function waitingBoard(job) {
  return job && ["booking", "boarded", "dispatching"].includes(job.status);
}

async function act() {
  const job = shownJob();
  const button = document.getElementById("dact");
  if (!job || !button.dataset.action) return;
  button.disabled = true;
  button.classList.add("is-loading");
  try {
    const response = await fetch(`/api/jobs/${job.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: button.dataset.action }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok && response.status !== 200) throw new Error(body.error || "That step did not go through.");
    await refresh();
  } catch (err) {
    document.getElementById("derror").textContent = err.message || "That step did not go through.";
  } finally {
    button.disabled = false;
    button.classList.remove("is-loading");
  }
}

async function shift(name, mode) {
  const response = await fetch(`/api/drivers/${encodeURIComponent(name)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shift: mode, busyForMinutes: 30 }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    document.getElementById("derror").textContent = body.error || "The shift did not change.";
    return;
  }
  await refresh();
}

async function retry(id, status) {
  const button = document.querySelector(`[data-id="${id}"] [data-retry]`);
  if (button) button.disabled = true;
  const intake = status === "booking";
  const url = intake ? `${customerBase}/api/rides/${id}/retry` : `/api/jobs/${id}/retry`;
  if (intake && !customerBase) {
    document.getElementById("derror").textContent = "The customer address is missing.";
    if (button) button.disabled = false;
    return;
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) document.getElementById("derror").textContent = body.error || "Retry did not go through.";
    else document.getElementById("derror").textContent = "";
  } catch (error) {
    document.getElementById("derror").textContent = "Retry did not go through.";
  }
  if (button) button.disabled = false;
  await refresh();
}

document.getElementById("jobs").addEventListener("click", (event) => {
  const retryButton = event.target.closest("[data-retry]");
  if (retryButton) {
    event.stopPropagation();
    const row = retryButton.closest(".job");
    if (row) retry(row.dataset.id, retryButton.dataset.status);
    return;
  }
  const row = event.target.closest(".job");
  if (!row || row.dataset.id === "finished") return;
  const job = jobs.find((item) => item.id === row.dataset.id);
  if (job && job.driverName) selected = job.driverName;
  remember();
  syncJobs();
  syncDrivers();
  paintPhone();
});

document.getElementById("drivers").addEventListener("click", (event) => {
  const shiftButton = event.target.closest("[data-shift] button");
  const row = event.target.closest(".driver");
  if (!row) return;
  if (shiftButton) {
    shift(row.dataset.name, shiftButton.dataset.value);
    return;
  }
  selected = row.dataset.name;
  remember();
  syncJobs();
  syncDrivers();
  paintPhone();
});

document.getElementById("dact").addEventListener("click", act);

async function boot() {
  document.getElementById("dclock").textContent = Desk.clockNow();
  setInterval(() => { document.getElementById("dclock").textContent = Desk.clockNow(); }, 1000);
  const health = await fetch("/api/health").then((response) => response.json());
  customerBase = health.customer || "";
  lines = await fetch("/route.json").then((response) => response.json());
  await refresh();
  setInterval(refresh, 2000);
}

boot();
