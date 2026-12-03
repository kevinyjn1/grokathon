const params = new URLSearchParams(location.search);
const framed = params.get("frame") === "1";
const phone = params.get("phone") === "1";
let crewShown = !phone;
let refreshBusy = false;
if (framed) document.getElementById("shell").classList.add("frame", "crew");
if (phone) {
  document.documentElement.classList.add("as-phone", "view-driver");
  document.getElementById("phone-switch").hidden = false;
  document.getElementById("driver-picks").hidden = false;
}

let jobs = [];
let drivers = [];
let selected = params.get("driver") || "";
let mapKey = "";
let tickAt = 0;
let tickBase = 0;
let shownId = "";
let customerBase = "";

function text(id, value) {
  const node = document.getElementById(id);
  const next = Desk.plain ? Desk.plain(value) : String(value == null ? "" : value);
  if (node.textContent !== next) node.textContent = next;
}

function remember() {
  const url = new URL(location.href);
  if (selected) url.searchParams.set("driver", selected);
  else url.searchParams.delete("driver");
  if (framed) url.searchParams.set("frame", "1");
  if (phone) url.searchParams.set("phone", "1");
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
  if (job.chosen) bits.push([job.routeChoice === "direct" ? "direct" : "long", job.chosen]);
  if (job.urgent) bits.push(["urgent", "Urgent"]);
  if (job.status === "holding") bits.push(["wait", "Waiting for a driver"]);
  else if (job.status === "booking" || job.status === "dispatching" || job.status === "boarded") bits.push(["wait", "Grok is choosing"]);
  else if (["assigned", "accepted", "started"].includes(job.status)) bits.push(["assigned", "Assigned"]);
  return bits;
}

function lineFor(job) {
  if (job.status === "cancelled") return "Cancelled by the rider";
  if (job.driverName && job.pickupTime) return `${job.driverName}, pickup ${job.pickupTime}`;
  if (job.status === "holding") return "Waiting for a driver";
  if (job.error === "Grok is taking longer than usual." || job.error === "Grok has not answered.") return job.error;
  if (job.crewError) return job.crewError;
  if (job.status === "booking") return "Grok is choosing the drive";
  return "Grok is choosing a driver";
}

function syncJobs() {
  const box = document.getElementById("jobs");
  const open = jobs.filter((job) => job.status !== "completed" && job.status !== "cancelled");
  const finished = jobs.filter((job) => job.status === "completed");
  const cancelled = jobs.filter((job) => job.status === "cancelled");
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
    if (phone) done.querySelector(".t17").textContent = `Finished tonight: ${finished.length}`;
    done.querySelector("[data-count]").textContent = phone ? "" : (finished.length === 1 ? "1 ride" : `${finished.length} rides`);
  }
  let dropped = box.querySelector('[data-id="cancelled"]');
  if (cancelled.length) {
    keep.add("cancelled");
    if (!dropped) {
      dropped = document.createElement("div");
      dropped.className = "job is-done";
      dropped.dataset.id = "cancelled";
      dropped.innerHTML = '<i class="bar"></i><span class="job-main"><span class="t17"></span></span>';
      box.appendChild(dropped);
    }
    dropped.querySelector(".t17").textContent = `Cancelled by the rider: ${cancelled.length}`;
  }
  box.querySelectorAll(".job").forEach((row) => {
    if (!keep.has(row.dataset.id)) row.remove();
  });
  const order = open.map((job) => job.id).concat(finished.length ? ["finished"] : []).concat(cancelled.length ? ["cancelled"] : []);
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
      row.innerHTML = '<span class="avatar"></span><div><span class="t17" data-label></span><div class="t12 muted" data-detail></div></div><div class="seg small" data-shift><button type="button" data-value="free">Free</button><button type="button" data-value="busy">Busy 30</button><button type="button" data-value="off">Off</button></div>';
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
    else detail += `Free, ${Desk.duration(driver.minutesAway)} away`;
    row.querySelector("[data-detail]").textContent = detail;
    row.querySelectorAll("[data-shift] button").forEach((button) => {
      button.setAttribute("aria-pressed", button.dataset.value === driver.shift ? "true" : "false");
    });
  });
}

let hideFinished = false;

function shownJob() {
  const open = openJob(selected);
  if (open) {
    hideFinished = false;
    return open;
  }
  if (hideFinished) return null;
  return jobs.find((job) => job.driverName === selected && job.status === "completed") || null;
}

let briefToken = 0;
let briefLive = false;
let briefText = "";
let briefCancelledAt = 0;
let briefPlayback = null;

function stopBriefAudio() {
  const playback = briefPlayback;
  briefPlayback = null;
  if (playback) playback.stop();
}

function stopBrief() {
  briefToken += 1;
  briefLive = false;
  briefText = "";
  briefCancelledAt = Date.now();
  stopBriefAudio();
  const button = document.getElementById("office-speaker");
  if (button) button.classList.remove("is-reading");
}

async function playBrief(parts, index, token, button) {
  if (token !== briefToken) return;
  if (index >= parts.length) {
    briefLive = false;
    button.classList.remove("is-reading");
    return;
  }
  if (parts[index + 1]) Desk.fetchClip(parts[index + 1]).catch(function () { /* this part falls back on its own */ });
  let playback = null;
  try {
    const blob = await Promise.race([
      Desk.fetchClip(parts[index]),
      new Promise(function (_, reject) { setTimeout(function () { reject(new Error("slow")); }, 1500); }),
    ]);
    if (token !== briefToken) return;
    playback = await Desk.playBlob(blob);
  } catch (error) {
    if (token !== briefToken) return;
    playback = Desk.fallbackUtterance(parts[index]);
  }
  if (token !== briefToken) {
    playback.stop();
    return;
  }
  briefPlayback = playback;
  playback.start();
  const reason = await playback.done;
  if (briefPlayback === playback) briefPlayback = null;
  if (token !== briefToken || reason !== "ended") {
    if (token === briefToken) {
      briefLive = false;
      button.classList.remove("is-reading");
    }
    return;
  }
  setTimeout(function () { playBrief(parts, index + 1, token, button); }, 250);
}

function ensureBriefSpeaker() {
  const button = document.getElementById("office-speaker");
  if (!button || button.dataset.bound) return;
  button.dataset.bound = "1";
  button.addEventListener("click", () => {
    Desk.unlockAudio();
    if (briefLive) {
      stopBrief();
      return;
    }
    const brief = (document.getElementById("dbrief").textContent || "").trim();
    const parts = Desk.speechParts(brief);
    if (!parts.length) return;
    const token = ++briefToken;
    briefLive = true;
    briefText = brief;
    button.classList.add("is-reading");
    const wait = Math.max(0, 100 - (Date.now() - briefCancelledAt));
    const run = () => {
      if (token !== briefToken) return;
      playBrief(parts, 0, token, button);
    };
    if (wait) setTimeout(run, wait);
    else run();
  });
}

function pickupLine(name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return "";
  if (/^near\b/i.test(trimmed)) return `Pickup ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`;
  return `Pickup at ${trimmed}`;
}

function paintPhone() {
  ensureBriefSpeaker();
  const job = shownJob();
  const screen = document.getElementById("dscreen");
  const driver = drivers.find((item) => item.name === selected);
  text("downer", driver ? `${driver.name}, driver` : "Driver");
  screen.classList.toggle("is-empty", !job);
  if (!job) drawDriver(null);
  const button = document.getElementById("dact");
  if (!job) {
    if (briefLive) stopBrief();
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
    return;
  }
  const nextBrief = job.driverBrief || "";
  if (briefLive && nextBrief.trim() !== briefText) stopBrief();
  document.getElementById("dwords").hidden = !nextBrief;
  text("dbrief", nextBrief);
  const scenic = job.routeChoice === "scenic";
  text("dtitle", job.chosen || job.destination || "");
  text("dmins", Desk.duration(scenic ? job.scenicMinutes : job.directMinutes));
  text("dtime", Desk.clockNow());
  text("dsub", pickupLine(job.pickupName));
  const strip = document.getElementById("dstrip");
  const signature = `${job.id}|${job.routeChoice}`;
  if (strip.dataset.signature !== signature) {
    strip.dataset.signature = signature;
    strip.replaceChildren(Desk.strip(scenic ? [job.pickupName || "Pickup", job.chosen || "", job.destination || ""] : [job.pickupName || "Pickup", job.destination || ""], scenic ? "scenic" : ""));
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
  drawDriver(job);
}

let driverMap = null;
let driverReady = null;
let driverFailed = false;
let driverLines = [];
let driverMarks = [];

function drawDriver(job) {
  const holder = document.getElementById("dmap");
  if (!holder) return;
  if (!job || !job.pickupPoint || !job.destinationPoint) {
    holder.innerHTML = "";
    return;
  }
  if (driverFailed) { plainDriver(holder, job); return; }
  const key = `${job.id}|${(job.path || []).length}`;
  if (driverMap && mapKey === key) return;
  mapKey = key;
  const paint = function () {
    driverLines.forEach((line) => line.setMap(null));
    driverMarks.forEach((mark) => mark.setMap(null));
    driverLines = [];
    driverMarks = [];
    const path = job.path && job.path.length > 1 ? job.path : [job.pickupPoint, job.destinationPoint];
    const scenic = job.routeChoice === "scenic";
    driverLines.push(new google.maps.Polyline({
      map: driverMap,
      path: path,
      strokeColor: scenic ? "#ffffff" : "#12251f",
      strokeOpacity: scenic ? 1 : 0.6,
      strokeWeight: scenic ? 9 : 0,
      icons: scenic ? [{
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 3.2, fillColor: "#1f6f62", fillOpacity: 1, strokeWeight: 0 },
        offset: "0",
        repeat: "16px",
      }] : [{
        icon: { path: "M 0,-1 0,1", strokeOpacity: 0.6, strokeColor: "#12251f", scale: 3 },
        offset: "0",
        repeat: "14px",
      }],
    }));
    [job.pickupPoint, job.destinationPoint].forEach((point, index) => {
      driverMarks.push(new google.maps.Marker({
        map: driverMap,
        position: point,
        clickable: false,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: index ? 8 : 7,
          fillColor: index ? "#1f6f62" : "#ffffff",
          fillOpacity: 1,
          strokeColor: index ? "#ffffff" : "#12251f",
          strokeWeight: 3,
        },
      }));
    });
    const bounds = new google.maps.LatLngBounds();
    path.forEach((point) => bounds.extend(point));
    google.maps.event.trigger(driverMap, "resize");
    driverMap.fitBounds(bounds, 18);
  };
  if (driverMap) { paint(); return; }
  if (driverFailed) { plainDriver(holder, job); return; }
  fetch("/api/config").then((response) => response.json()).then((cfg) => {
    if (!cfg.googleMapsKey) { driverFailed = true; plainDriver(holder, job); return; }
    return loadDriverMap(cfg.googleMapsKey, holder).then((ok) => {
      if (!ok) plainDriver(holder, job);
      else paint();
    });
  }).catch(() => { driverFailed = true; plainDriver(holder, job); });
}

function plainDriver(holder, job) {
  holder.replaceChildren();
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 280 220");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x1", "48");
  line.setAttribute("y1", "160");
  line.setAttribute("x2", "220");
  line.setAttribute("y2", "56");
  line.setAttribute("stroke", "#12251f");
  line.setAttribute("stroke-width", "2");
  svg.appendChild(line);
  [[48, 160, "#ffffff", "#12251f", (job && job.pickupName) || "Pickup"], [220, 56, "#1f6f62", "#ffffff", (job && job.destination) || "Drop-off"]].forEach((pin) => {
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("cx", pin[0]);
    dot.setAttribute("cy", pin[1]);
    dot.setAttribute("r", "8");
    dot.setAttribute("fill", pin[2]);
    dot.setAttribute("stroke", pin[3]);
    dot.setAttribute("stroke-width", "3");
    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    const width = String(pin[4]).length * 7;
    const left = pin[0] + 14 + width > 272 ? pin[0] - 8 : pin[0] + 14;
    label.setAttribute("text-anchor", left < pin[0] ? "end" : "start");
    label.setAttribute("x", left);
    label.setAttribute("y", pin[1] + 4);
    label.setAttribute("fill", "#12251f");
    label.setAttribute("font-size", "12");
    label.setAttribute("font-weight", "600");
    label.textContent = pin[4];
    svg.append(dot, label);
  });
  holder.appendChild(svg);
}

function loadDriverMap(key, holder) {
  if (driverReady) return driverReady;
  driverReady = new Promise((resolve) => {
    window.gm_authFailure = function () {
      driverFailed = true;
      plainDriver(holder, null);
      resolve(false);
    };
    const start = function (g) {
      var h, a, k, p = "The Google Maps JavaScript API", c = "google", l = "importLibrary", q = "__ib__", m = document, b = window;
      b = b[c] || (b[c] = {});
      var d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams();
      var u = () => h || (h = new Promise(async function (f, n) {
        await (a = m.createElement("script"));
        e.set("libraries", [...r] + "");
        for (k in g) e.set(k.replace(/[A-Z]/g, (t) => "_" + t[0].toLowerCase()), g[k]);
        e.set("callback", c + ".maps." + q);
        a.src = "https://maps." + c + "apis.com/maps/api/js?" + e;
        d[q] = f;
        a.onerror = () => { h = n(Error(p + " could not load.")); };
        m.head.append(a);
      }));
      if (!d[l]) d[l] = (f) => { r.add(f); return u().then(() => d[l](f)); };
    };
    try { start({ key: key, v: "weekly" }); }
    catch (error) { driverFailed = true; resolve(false); return; }
    google.maps.importLibrary("maps").then((lib) => {
      driverMap = new lib.Map(holder, {
        center: jobCenter(holder),
        zoom: 13,
        disableDefaultUI: true,
        gestureHandling: "none",
        clickableIcons: false,
        streetViewControl: false,
        backgroundColor: "#e7eee6",
      });
      if (window.__longwayMaps) window.__longwayMaps.map += 1;
      else window.__longwayMaps = { map: 1, panorama: 0 };
      resolve(true);
    }).catch(() => { driverFailed = true; resolve(false); });
  });
  return driverReady;
}

function jobCenter() {
  return { lat: 42.28, lng: -83.74 };
}

function syncPicks() {
  const box = document.getElementById("driver-picks");
  if (!box || !phone) return;
  box.replaceChildren();
  ["Maya", "Jonah", "Priya"].forEach((name) => {
    const driver = drivers.find((item) => item.name === name);
    if (!driver) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pick" + (name === selected ? " on" : "");
    button.innerHTML = `<span class="avatar">${name.slice(0, 1)}</span><span>${name}</span>`;
    button.addEventListener("click", () => {
      selected = name;
      remember();
      syncJobs();
      syncDrivers();
      syncPicks();
      paintPhone();
    });
    box.appendChild(button);
  });
}

function tellParent() {
  if (!phone || window.parent === window || !customerBase) return;
  const waiting = jobs.some((job) => ["assigned", "accepted", "started"].includes(job.status));
  window.parent.postMessage({ type: "longway-crew", waiting }, new URL(customerBase).origin);
}

async function refresh(force) {
  if (refreshBusy) return;
  if (!force && document.hidden) return;
  if (phone && !crewShown && !force) return;
  refreshBusy = true;
  try {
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
    syncPicks();
    tellParent();
    const current = shownJob();
    if (!current || current.id !== shownId || (current && waitingBoard(current))) {
      shownId = current ? current.id : "";
      tickBase = current ? current.seconds : 0;
      tickAt = Date.now();
    }
    paintPhone();
  } finally {
    refreshBusy = false;
  }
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
window.addEventListener("pagehide", stopBrief);
window.addEventListener("beforeunload", stopBrief);

window.addEventListener("message", (event) => {
  if (!phone || !event.data) return;
  if (customerBase) {
    try {
      if (event.origin !== new URL(customerBase).origin) return;
    } catch (error) {
      return;
    }
  }
  if (event.data.type === "longway-reset") {
    hideFinished = true;
    shownId = "";
    stopBrief();
    jobs = jobs.filter((job) => !["assigned", "accepted", "started"].includes(job.status));
    paintPhone();
    refresh(true);
    return;
  }
  if (event.data.type !== "longway-visible") return;
  crewShown = !!event.data.visible && !document.hidden;
  if (crewShown) {
    refresh();
    if (driverMap && window.google) google.maps.event.trigger(driverMap, "resize");
  }
});

document.addEventListener("visibilitychange", () => {
  if (!phone || document.hidden || !crewShown) return;
  refresh();
});

const switcher = document.getElementById("phone-switch");
if (switcher) {
  switcher.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) return;
    const view = button.dataset.view;
    document.documentElement.classList.toggle("view-office", view === "office");
    document.documentElement.classList.toggle("view-driver", view === "driver");
    switcher.querySelectorAll("button").forEach((item) => {
      item.setAttribute("aria-pressed", item === button ? "true" : "false");
    });
  });
}

async function boot() {
  if (!phone) {
    document.getElementById("dclock").textContent = Desk.clockNow();
    setInterval(() => {
      const now = Desk.clockNow();
      document.getElementById("dclock").textContent = now;
      const screen = document.getElementById("dscreen");
      const time = document.getElementById("dtime");
      if (time && screen && !screen.classList.contains("is-empty")) time.textContent = now;
    }, 1000);
  }
  const health = await fetch("/api/health").then((response) => response.json());
  customerBase = health.customer || "";
  if (!phone) crewShown = true;
  await refresh();
  setInterval(refresh, 2000);
  if (window.parent !== window) window.parent.postMessage({ type: "longway-ready", role: "crew" }, "*");
}

boot();
