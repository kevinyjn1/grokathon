let rides = [];
let follow = new URLSearchParams(location.search).get("ride") || "";
let crewBase = "";
let lines = {};
let tickAt = 0;
let tickBase = 0;

function ev(ride, name) {
  const found = (ride.events || []).find((item) => item.name === name);
  return found ? found.seconds : null;
}

function has(ride, name) {
  return ev(ride, name) != null;
}

function current() {
  return rides.find((ride) => ride.id === follow) || null;
}

function liveSeconds(ride) {
  if (!ride) return 0;
  const live = ride.status === "booking" || ride.status === "dispatching" || ride.status === "boarded";
  if (!live) return ride.seconds;
  return tickBase + Math.floor((Date.now() - tickAt) / 1000);
}

function duration(start, end, live) {
  if (start == null) return null;
  if (end != null) return Math.max(0, end - start);
  return live;
}

function card(kind) {
  return document.getElementById(kind === "intake" ? "card-intake" : "card-dispatch");
}

function ensureCard(kind) {
  const node = card(kind);
  if (node.dataset.ready) return node;
  node.dataset.ready = "1";
  const number = kind === "intake" ? "1" : "2";
  const name = kind === "intake" ? "Intake" : "Dispatch";
  const from = kind === "intake" ? "the customer app" : "the crew app";
  const posted = kind === "intake" ? "Posted the job to the crew app" : "Posted the assignment to the crew app";
  const idle = kind === "intake"
    ? "A booking will start this. Grok chooses the drive."
    : "After the drive is chosen, Grok picks a free driver.";
  node.innerHTML = `
    <div data-idle><p class="t17">${name}</p><p class="on-muted">${idle}</p></div>
    <div data-work hidden>
      <div class="flow-head"><span class="num"><i class="pulse-dot"></i></span><span class="name">${name}</span><span class="secs" data-live></span></div>
      <p class="t15">Grok is deciding</p>
      <div class="ph"></div><div class="ph"></div><div class="ph"></div>
      <p class="t13" data-work-mark></p>
      <button class="btn" type="button" data-retry hidden>Retry</button>
    </div>
    <div data-done hidden>
      <div class="flow-head"><span class="num">${number}</span><span class="name">${name}</span><span class="secs" data-frozen></span></div>
      <p class="t12 on-muted">Webhook from ${from} <span class="run" data-run></span></p>
      <p class="t17" data-decision></p>
      <div data-strip></div>
      <p class="office-quote" data-quote></p>
      <p class="t12 on-muted">${posted}</p>
      <p class="t13" data-mark></p>
    </div>`;
  return node;
}

function modeOf(ride, kind) {
  if (!ride) return "idle";
  if (kind === "intake") {
    if (!has(ride, "Intake run started") && ride.status === "booking" && !ride.intakeRunId) return ride.seconds > 0 ? "work" : "work";
    if (ride.status === "booking") return "work";
    return "done";
  }
  if (!has(ride, "Job on the board") && ride.status === "booking") return "idle";
  if (ride.status === "boarded" || ride.status === "dispatching") return "work";
  if (ride.status === "holding" || has(ride, "Driver and pickup") || ["assigned", "accepted", "started", "completed"].includes(ride.status)) return "done";
  return "idle";
}

function paintCard(ride, kind) {
  const node = ensureCard(kind);
  const mode = modeOf(ride, kind);
  node.classList.toggle("idle", mode === "idle");
  node.classList.toggle("working", mode === "work");
  node.querySelector("[data-idle]").hidden = mode !== "idle";
  node.querySelector("[data-work]").hidden = mode !== "work";
  node.querySelector("[data-done]").hidden = mode !== "done";
  const live = liveSeconds(ride);
  if (mode === "work") {
    const seconds = kind === "intake" ? live : live;
    node.querySelector("[data-live]").textContent = Desk.age(seconds);
    const mark = ride && ride.error && (ride.status === "booking" || ride.status === "dispatching" || ride.status === "boarded") ? ride.error : "";
    const mine = (kind === "intake" && ride.status === "booking") || (kind === "dispatch" && ride.status !== "booking");
    node.querySelector("[data-work-mark]").textContent = mine ? mark : "";
    const retry = node.querySelector("[data-work] [data-retry]");
    const can = Boolean(ride && ride.canRetry && mine && (ride.status === "booking" || ride.status === "boarded" || ride.status === "dispatching"));
    retry.hidden = !can;
    retry.disabled = false;
  }
  if (mode === "done" && ride) {
    const start = ev(ride, kind === "intake" ? "Intake run started" : "Dispatch run started");
    const end = ev(ride, kind === "intake" ? "Job on the board" : "Driver and pickup");
    const frozen = duration(start, end, null);
    node.querySelector("[data-frozen]").textContent = frozen == null ? "" : Desk.age(frozen);
    const run = Desk.runId(kind === "intake" ? ride.intakeRunId : ride.dispatchRunId);
    node.querySelector("[data-run]").textContent = run ? `run ${run}` : "";
    node.querySelector("[data-run]").hidden = !run;
    if (kind === "intake") {
      node.querySelector("[data-decision]").textContent = ride.routeChoice === "scenic" ? "Chose the long way" : ride.routeChoice === "direct" ? "Chose the direct drive" : "Chose the drive";
      const geo = lines[ride.destinationId] || {};
      const strip = node.querySelector("[data-strip]");
      const signature = `${ride.destinationId}|${ride.routeChoice}`;
      if (strip.dataset.signature !== signature) {
        strip.dataset.signature = signature;
        strip.replaceChildren(Desk.strip(ride.routeChoice === "direct" ? ["Ross", ride.destination] : geo.stops || [], "signal"));
      }
      node.querySelector("[data-quote]").textContent = Desk.clean(ride.riderLine);
    } else {
      const who = ride.driverName ? `Sent ${ride.driverName}, pickup at ${ride.pickupTime || "Ross"}` : "Waiting for a driver";
      node.querySelector("[data-decision]").textContent = ride.status === "holding" ? "Waiting for a driver" : who;
      node.querySelector("[data-strip]").replaceChildren();
      node.querySelector("[data-quote]").textContent = Desk.clean(ride.dispatchReason || ride.crewError);
    }
    node.querySelector("[data-mark]").textContent = "";
  }
}

function paint() {
  const ride = current();
  const title = document.getElementById("g-title");
  const pill = document.getElementById("g-pill");
  const line = document.getElementById("g-line");
  if (!ride) {
    title.textContent = "Waiting for a booking";
    pill.textContent = "Idle";
    pill.className = "pill idle";
    line.textContent = "A ride shows up here when the rider books.";
  } else {
    title.textContent = `Ride to ${ride.destination}`;
    const working = ride.status === "booking" || ride.status === "dispatching" || ride.status === "boarded";
    pill.textContent = working ? "Working" : ride.status === "holding" ? "Waiting" : "Done";
    pill.className = working || ride.status === "holding" ? "pill wait" : "pill assigned";
    const booked = (ride.events || []).find((item) => item.name === "Request received");
    line.textContent = `Booked ${booked ? booked.time : ""}. Each workflow starts with a webhook from an app and ends with Grok's answer.`;
  }
  ["booking", "drive", "roster", "pickup"].forEach((name) => {
    const arrow = document.querySelector(`[data-arrow="${name}"]`);
    let on = false;
    if (ride) {
      if (name === "booking") on = has(ride, "Intake run started") || Boolean(ride.intakeRunId);
      if (name === "drive") on = has(ride, "Job on the board") || Boolean(ride.routeChoice);
      if (name === "roster") on = has(ride, "Dispatch run started") || Boolean(ride.dispatchRunId);
      if (name === "pickup") on = has(ride, "Driver and pickup");
    }
    arrow.classList.toggle("on", on);
  });
  paintCard(ride, "intake");
  paintCard(ride, "dispatch");
  const runs = rides.reduce((count, item) => count + (item.intakeRunId ? 1 : 0) + (item.dispatchRunId ? 1 : 0), 0);
  const samples = [];
  rides.forEach((item) => {
    const intake = duration(ev(item, "Intake run started"), ev(item, "Job on the board"), null);
    const dispatch = duration(ev(item, "Dispatch run started"), ev(item, "Driver and pickup"), null);
    if (intake != null) samples.push(intake);
    if (dispatch != null) samples.push(dispatch);
  });
  samples.sort((a, b) => a - b);
  const median = samples.length ? samples[Math.floor(samples.length / 2)] : null;
  const foot = document.getElementById("g-foot");
  if (!ride) {
    foot.textContent = median == null
      ? `${rides.length} rides. ${runs} Grok runs. No answers yet.`
      : `${rides.length} rides. ${runs} Grok runs. Median answer ${median} s.`;
  } else {
    const assigned = ev(ride, "Driver and pickup");
    const answer = assigned == null ? "" : `Booked to driver assigned in ${Desk.age(assigned)}. `;
    foot.textContent = `${answer}${runs} Grok runs.`;
  }
}

async function load() {
  const response = await fetch("/api/rides");
  if (!response.ok) return;
  const body = await response.json();
  rides = body.rides || [];
  if (follow && !rides.some((ride) => ride.id === follow)) follow = "";
  if (!follow && rides.length) {
    const open = rides.find((ride) => ride.status !== "completed");
    if (open) follow = open.id;
  }
  const ride = current();
  if (ride) {
    tickBase = ride.seconds || 0;
    tickAt = Date.now();
    const url = new URL(location.href);
    if (url.searchParams.get("ride") !== ride.id) {
      url.searchParams.set("ride", ride.id);
      history.replaceState(null, "", url);
    }
  }
  paint();
}

async function retry(kind) {
  const ride = current();
  if (!ride) return;
  const button = document.querySelector(`#card-${kind} [data-retry]`);
  if (button) button.disabled = true;
  const url = kind === "intake" ? `/api/rides/${ride.id}/retry` : `${crewBase}/api/jobs/${ride.id}/retry`;
  try {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      document.getElementById("g-line").textContent = body.error || "Retry did not go through.";
    }
  } catch (error) {
    document.getElementById("g-line").textContent = "Retry did not go through.";
  }
  if (button) button.disabled = false;
  await load();
}

document.getElementById("panel").addEventListener("click", (event) => {
  const button = event.target.closest("[data-retry]");
  if (!button) return;
  const kind = button.closest("article").dataset.kind;
  retry(kind);
});

window.addEventListener("message", (event) => {
  if (event.origin !== location.origin) return;
  if (!event.data || event.data.type !== "longway" || !event.data.rideId) return;
  follow = event.data.rideId;
  load();
});

async function boot() {
  const health = await fetch("/api/health").then((response) => response.json());
  crewBase = health.crew || "";
  if (!crewBase) {
    document.getElementById("g-line").textContent = "The crew address is missing.";
    return;
  }
  lines = await fetch("/route.json").then((response) => response.json());
  const ride = follow ? `&ride=${encodeURIComponent(follow)}` : "";
  document.getElementById("customer-frame").src = `/?frame=1${ride}`;
  document.getElementById("crew-frame").src = `${crewBase}/?frame=1`;
  ensureCard("intake");
  ensureCard("dispatch");
  await load();
  setInterval(load, 2000);
  setInterval(() => { if (current()) paint(); }, 1000);
}

boot();
